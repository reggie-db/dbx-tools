/**
 * An auth-injecting `fetch` for Databricks upstreams.
 *
 * Absolute Databricks URLs are authenticated with the matched profile.
 * Relative URLs resolve against the static upstream. Redirects are followed
 * here so injected credentials never cross to another origin.
 *
 * @module
 */

import { log } from "@dbx-tools/shared-core";

import { decideTarget, type Decision } from "./decide.ts";
import { forwardRequest } from "./forward.ts";
import type { DatabricksFetchOptions } from "./options.ts";
import {
  type DatabricksFetchDependencies,
  type DatabricksFetchRuntime,
  createDatabricksFetchRuntime,
} from "./runtime.ts";

const logger = log.logger("auth:fetch:fetch");
const MAX_REDIRECTS = 20;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

/** Error raised when a target cannot receive credentials. */
export class DatabricksFetchRejectedError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "DatabricksFetchRejectedError";
  }
}

/** Create a `fetch` that adds Databricks credentials for resolved upstreams. */
export function createDatabricksFetch(
  options: DatabricksFetchOptions | DatabricksFetchRuntime = {},
  dependencies: DatabricksFetchDependencies = {},
): typeof globalThis.fetch {
  const {
    options: resolved,
    decide: context,
    forward,
  } = createDatabricksFetchRuntime(options, dependencies);
  const fetcher = dependencies.fetcher ?? globalThis.fetch.bind(globalThis);
  return (async (input: string | URL | Request, init: RequestInit = {}) => {
    const request = input instanceof Request ? input : undefined;
    let url = targetUrl(request ? request.url : (input as string | URL), resolved.upstream);
    let method = init.method ?? request?.method ?? "GET";
    let body = init.body ?? request?.body ?? undefined;
    const headers = new Headers(init.headers ?? request?.headers);
    const manual = (init.redirect ?? request?.redirect) === "manual";
    for (let hop = 0; ; hop += 1) {
      const decision: Decision = decideTarget(url, context);
      if (decision.action === "reject") {
        if (hop === 0) throw new DatabricksFetchRejectedError(decision.status, decision.reason);
        headers.delete("authorization");
      }
      const requestInit: RequestInit = {
        ...init,
        method,
        headers,
        ...(body !== undefined && body !== null ? { body } : {}),
        ...(isStream(body) ? { duplex: "half" } : {}),
      } as RequestInit;
      const response =
        decision.action === "forward"
          ? await forwardRequest(decision, requestInit, forward)
          : await fetcher(url, { ...requestInit, redirect: "manual" });
      const location = response.headers.get("location");
      if (manual || !REDIRECT_STATUSES.has(response.status) || !location) return response;
      if (hop >= MAX_REDIRECTS) throw new TypeError("Too many redirects");
      await response.body?.cancel();
      const next = new URL(location, url);
      const crossOrigin = next.origin !== url.origin;
      if (crossOrigin) headers.delete("authorization");
      logger.debug("following redirect", {
        hop: hop + 1,
        status: response.status,
        from: url.origin,
        to: `${next.origin}${next.pathname}`,
        crossOrigin,
      });
      if (
        response.status === 303 ||
        ((response.status === 301 || response.status === 302) && method === "POST")
      ) {
        method = "GET";
        body = undefined;
        headers.delete("content-type");
      } else if (isStream(body)) {
        return response;
      }
      url = next;
    }
  }) as typeof globalThis.fetch;
}

function targetUrl(input: string | URL, upstream: string | undefined): URL {
  const value = input instanceof URL ? input.toString() : input;
  try {
    return new URL(value);
  } catch {
    if (!upstream) {
      throw new TypeError(`Relative URL ${value} needs a static upstream`);
    }
    return new URL(value, upstream);
  }
}

function isStream(body: unknown): body is ReadableStream {
  return typeof ReadableStream !== "undefined" && body instanceof ReadableStream;
}
