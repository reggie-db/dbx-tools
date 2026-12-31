/** Native AI SDK execution for callers that already have model messages. */

import { fetchWorkspace, workspace } from "@dbx-tools/auth-fetch";
import { classifyRouteFailure } from "@dbx-tools/model";
import type { DatabricksLanguageModel } from "@dbx-tools/model-transport";
import { parseRecord } from "@dbx-tools/shared-core";
import { APICallError } from "ai";

import { type FailoverExecutor, type RoutePlan } from "./failover.ts";
import { createGatewayLanguageModel } from "./translation.ts";
import {
  isProfileUnavailableError,
  profileRateLimit,
  type ModelGatewayProfile,
  type ProfileDispatch,
  type ProfileFallback,
} from "./profile-fallback.ts";

type ModelParams = Parameters<DatabricksLanguageModel["doGenerate"]>[0];
type NativeOutcome<T> =
  | { readonly kind: "success"; readonly value: T }
  | {
      readonly kind: "failure";
      readonly error: unknown;
      readonly failure: NonNullable<ReturnType<typeof classifyRouteFailure>>;
    };

/** Dependencies for one concrete in-process native model. */
export interface NativeLanguageModelOptions {
  /** Concrete route plan, resolved before provider-dependent prompt preparation. */
  readonly plan: RoutePlan;
  /** Ordered Databricks identities explicitly allowed for this request. */
  readonly profiles: readonly ModelGatewayProfile[];
  /** Shared gateway executor. */
  readonly executor: FailoverExecutor;
  /** Shared gateway profile state. */
  readonly profileFallback: ProfileFallback;
  /** Optional provider name used when constructing provider options. */
  readonly providerName?: string;
  /** Per-conversation key for prompt-cache directives. */
  readonly promptCacheKey?: string;
}

/** Construct a concrete provider before prompt preparation; no wire protocol translation occurs. */
export async function createNativeLanguageModel(
  options: NativeLanguageModelOptions,
): Promise<DatabricksLanguageModel> {
  const primary = options.plan.candidates[0];
  const profile = options.profiles[0];
  if (!primary || !profile) {
    throw new Error("Native gateway model requires a candidate and profile");
  }
  const model = await nativeModel(primary.target, profile, options);
  // Prompt preparation already happened against the first concrete model. Until
  // we can reprepare, only this model can safely be retried on other profiles.
  const plan: RoutePlan = { ...options.plan, candidates: [primary], replan: undefined };
  return {
    specificationVersion: "v4",
    provider: model.provider,
    modelId: model.modelId,
    supportedUrls: model.supportedUrls,
    doGenerate: (params) =>
      executeNative(options, plan, params, (native, input) => native.doGenerate(input)),
    doStream: (params) =>
      executeNative(options, plan, params, (native, input) => native.doStream(input)),
  };
}

async function executeNative<T>(
  options: NativeLanguageModelOptions,
  plan: RoutePlan,
  params: ModelParams,
  perform: (model: DatabricksLanguageModel, params: ModelParams) => PromiseLike<T>,
): Promise<T> {
  const request = {
    profiles: options.profiles,
    signal: params.abortSignal ?? new AbortController().signal,
  };
  const result = await options.executor.executeNative<T>(plan, request, {
    attempt: async (candidate) => {
      const modelId = candidate.target.id;
      try {
        const dispatched = await options.profileFallback.dispatchAvailable(
          modelId,
          request.signal,
          async (profile): Promise<ProfileDispatch<NativeOutcome<T>>> => {
            try {
              const model = await nativeModel(candidate.target, profile, options);
              const value = await perform(model, {
                ...params,
                ...(candidate.reasoningEffort && params.reasoning === undefined
                  ? { reasoning: candidate.reasoningEffort }
                  : {}),
              });
              return { value: { kind: "success", value }, status: 200 };
            } catch (error) {
              request.signal.throwIfAborted();
              const upstream = APICallError.isInstance(error) ? error : undefined;
              const status = upstream?.statusCode;
              const failure =
                status === undefined
                  ? undefined
                  : classifyRouteFailure(status, upstream?.responseBody);
              if (!failure) throw error;
              return {
                value: { kind: "failure", error, failure },
                status,
                rateLimit: (now, policy) =>
                  profileRateLimit(
                    new Headers(upstream?.responseHeaders).get("retry-after"),
                    parseRecord(upstream?.responseBody),
                    now,
                    policy,
                  ),
              };
            }
          },
          options.executor.profileOptions(candidate, request),
        );
        if (dispatched.value?.kind === "success") return { value: dispatched.value.value };
        const retryAfter =
          dispatched.retryAfterMs === undefined ? {} : { retryAfterMs: dispatched.retryAfterMs };
        if (dispatched.value?.kind === "failure") {
          return {
            error: dispatched.value.error,
            failure: dispatched.value.failure,
            ...retryAfter,
          };
        }
        return { cooling: true, ...retryAfter };
      } catch (error) {
        request.signal.throwIfAborted();
        if (!isProfileUnavailableError(error)) throw error;
        return { error, failure: "unavailable" };
      }
    },
  });
  // Handoff: never observe, buffer or replay a stream returned by the provider.
  return result.value;
}

async function nativeModel(
  target: RoutePlan["candidates"][number]["target"],
  profile: ModelGatewayProfile,
  options: NativeLanguageModelOptions,
): Promise<DatabricksLanguageModel> {
  const { model } = await createGatewayLanguageModel(target, {
    client: profile.client,
    fetch: async (input, init) => {
      const request = new Request(input as string, init);
      const host = await workspace.workspaceHost(profile.client);
      if (new URL(request.url).origin !== new URL(host).origin) return globalThis.fetch(request);
      return fetchWorkspace(profile.client, request.url, {
        method: request.method,
        headers: request.headers,
        ...(request.method === "GET" || request.method === "HEAD"
          ? {}
          : { body: await request.text() }),
        signal: request.signal,
      });
    },
    ...(options.promptCacheKey ? { promptCacheKey: options.promptCacheKey } : {}),
    ...(options.providerName ? { providerName: options.providerName } : {}),
  });
  return model;
}
