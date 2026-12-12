/**
 * Ordered Databricks profile fallback for rate-limited OpenCode inference.
 *
 * @module
 */

import type { FallbackProfile } from "@dbx-tools/appkit-model-gateway";
import { type AuthClient, createAuthClient } from "@dbx-tools/auth";
import { fetchWorkspace, type WorkspaceFetchOptions } from "@dbx-tools/auth-fetch";
import { log } from "@dbx-tools/shared-core";

const logger = log.logger("code/profiles");

/** One workspace identity in fallback order, authenticated by its own auth client. */
export interface CodeProfile extends FallbackProfile {
  readonly auth: AuthClient;
}

/** Replays one native request across profiles in order after HTTP 429. */
export interface CodeProfilePool {
  readonly profiles: readonly CodeProfile[];
  /** Send the request for one real model service through the first profile that accepts it. */
  send(
    request: Request,
    model: string,
    onResponse?: (response: Response) => void,
  ): Promise<Response>;
}

/** Inputs for the profile pool. */
export interface CodeProfilePoolOptions {
  readonly primary: AuthClient;
  readonly fallbackProfiles?: readonly string[] | undefined;
  readonly configFile?: string | undefined;
}

/** Replaceable boundaries for tests. */
export interface CodeProfilePoolDependencies {
  readonly createAuthClient?: typeof createAuthClient;
  readonly fetch?: WorkspaceFetchOptions["fetcher"];
}

/**
 * Build the pool when fallback profiles are configured.
 *
 * The gateway owner supplies ordered cooldowns and retry timing. It loads only
 * here so single-profile use never imports it.
 */
export async function createCodeProfilePool(
  options: CodeProfilePoolOptions,
  dependencies: CodeProfilePoolDependencies = {},
): Promise<CodeProfilePool | undefined> {
  const names = [...new Set(options.fallbackProfiles ?? [])].filter(
    (name) => name !== options.primary.profile,
  );
  if (names.length === 0) return undefined;
  const create = dependencies.createAuthClient ?? createAuthClient;
  const profiles: CodeProfile[] = [
    {
      ...(options.primary.profile ? { profile: options.primary.profile } : {}),
      workspace: options.primary.host,
      auth: options.primary,
    },
    ...(await Promise.all(
      names.map(async (profile): Promise<CodeProfile> => {
        const auth = await create({
          profile,
          ...(options.configFile ? { configFile: options.configFile } : {}),
        });
        return { profile, workspace: auth.host, auth };
      }),
    )),
  ];
  const { ProfileFallback } = await import("@dbx-tools/appkit-model-gateway");
  const fallback = new ProfileFallback<CodeProfile>(profiles);
  logger.info("rate-limit profile fallback enabled", {
    profiles: profiles.map(({ profile }) => profile ?? "default"),
  });
  return {
    profiles,
    async send(request, model, onResponse) {
      const url = new URL(request.url);
      const body = request.body ? await request.clone().arrayBuffer() : undefined;
      const result = await fallback.requestAvailable(
        model,
        request.signal,
        async (profile) => {
          const response = await fetchWorkspace(
            profile.auth,
            `${url.pathname}${url.search}`,
            {
              method: request.method,
              headers: request.headers,
              ...(body !== undefined ? { body } : {}),
              signal: request.signal,
            },
            { login: false, ...(dependencies.fetch ? { fetcher: dependencies.fetch } : {}) },
          );
          onResponse?.(response);
          return response;
        },
        { profiles },
      );
      if (result.response && result.response.status !== 429) return result.response;
      return rateLimited(result.response, result.retryAfterMs);
    },
  };
}

/** Surface a real 429 so OpenCode's native retry owns the wait for the earliest recovery. */
function rateLimited(response: Response | undefined, retryAfterMs: number | undefined): Response {
  const retryAfter = String(Math.max(1, Math.ceil((retryAfterMs ?? 1_000) / 1_000)));
  if (response) {
    const headers = new Headers(response.headers);
    headers.set("retry-after", retryAfter);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
  return new Response(
    JSON.stringify({ error: { message: "Every configured Databricks profile is rate limited." } }),
    { status: 429, headers: { "content-type": "application/json", "retry-after": retryAfter } },
  );
}
