/**
 * AppKit workspace clients backed by the dbx-tools authentication lifecycle.
 *
 * AppKit 0.106 does not forward workspace IDs or custom transports to its
 * modular SDK clients. This module scopes dynamic auth and workspace-ID
 * headers to one client with AsyncLocalStorage, while a single fetch hook
 * applies them only to matching requests made inside that client's calls.
 *
 * @module
 */

import { AsyncLocalStorage } from "node:async_hooks";

import {
  createWorkspaceClient as createNativeWorkspaceClient,
  ServiceContext,
  type WorkspaceClient,
  type WorkspaceClientOptions as NativeWorkspaceClientOptions,
} from "@databricks/appkit";
import {
  createAuthClient,
  DEFAULT_ACCESS_TOKEN_HEADER,
  listProfiles,
  type AuthClient,
  type DatabricksAuthOptions,
  WORKSPACE_ID_HEADER,
} from "@dbx-tools/auth";

interface WorkspaceCallContext {
  origin(): Promise<string>;
  headers(signal?: AbortSignal): Promise<Readonly<Record<string, string>>>;
}

interface WorkspaceFetchState {
  readonly fetch: typeof globalThis.fetch;
  wrapper: typeof globalThis.fetch;
  readonly storage: AsyncLocalStorage<WorkspaceCallContext | undefined>;
  readonly proxies: WeakMap<object, object>;
  callerContextPatched: boolean;
}

const WORKSPACE_FETCH_STATE = Symbol.for("@dbx-tools/appkit.workspace-fetch-context");

type GlobalWithWorkspaceFetchState = typeof globalThis & {
  [WORKSPACE_FETCH_STATE]?: WorkspaceFetchState;
};

interface ExistingClientContextOptions {
  workspaceId?: string | Promise<string>;
}

/** Auth options plus AppKit's per-client user-agent metadata. */
export interface WorkspaceClientOptions extends DatabricksAuthOptions {
  /** AppKit product and user-agent metadata. */
  clientOptions?: NativeWorkspaceClientOptions["clientOptions"];
}

/**
 * Create a client-scoped AppKit workspace client.
 *
 * Auth options and `AuthClient` inputs create a native AppKit client whose
 * authorization is refreshed from `@dbx-tools/auth` for every request. An
 * existing native client keeps its own authentication and gains only the
 * configured workspace-ID header. Calling this function again with either the
 * original client or its returned proxy returns the same proxy.
 *
 * The proxy scopes raw calls, modular SDK accessors, deferred waiter methods,
 * and async iteration with `AsyncLocalStorage`. One process-wide fetch wrapper
 * reads that scope. It delegates to the fetch implementation that was already
 * installed, changes only authorization and workspace-ID headers for the
 * matching client origin, and leaves unrelated requests and headers intact.
 * A fetch wrapper installed later is not replaced; libraries that chain the
 * current fetch implementation therefore compose with this compatibility
 * layer in either installation order.
 */
export function createWorkspaceClient(options?: WorkspaceClientOptions): Promise<WorkspaceClient>;
/** Create an AppKit client from an already-resolved dynamic auth client. */
export function createWorkspaceClient(auth: AuthClient): Promise<WorkspaceClient>;
/** Preserve an existing AppKit client's auth while adding client-scoped workspace-ID handling. */
export function createWorkspaceClient(client: WorkspaceClient): WorkspaceClient;
export function createWorkspaceClient(
  source: WorkspaceClientOptions | AuthClient | WorkspaceClient = {},
): WorkspaceClient | Promise<WorkspaceClient> {
  if (isWorkspaceClient(source)) return wrapExistingWorkspaceClient(source);
  return createAuthenticatedWorkspaceClient(source);
}

async function createAuthenticatedWorkspaceClient(
  source: WorkspaceClientOptions | AuthClient,
): Promise<WorkspaceClient> {
  const { auth, clientOptions } = isAuthClient(source)
    ? { auth: source, clientOptions: undefined }
    : await createWorkspaceAuth(source);
  const headers = await auth.headers();
  const authorization = headerValue(headers, DEFAULT_ACCESS_TOKEN_HEADER);
  if (!authorization) throw new Error("Databricks authentication did not return authorization");
  const profile = isAuthClient(source) ? auth.profile : (source.profile ?? auth.profile);
  const client = createNativeWorkspaceClient({
    host: auth.host,
    ...(profile ? { profile } : {}),
    token: bearerToken(authorization),
    ...(clientOptions ? { clientOptions } : {}),
  });
  const origin = workspaceOrigin(auth.host);
  return wrapWorkspaceClient(client, {
    origin: () => Promise.resolve(origin),
    headers: (signal) => auth.headers(signal ? { signal } : {}),
  });
}

async function createWorkspaceAuth(
  source: WorkspaceClientOptions,
): Promise<{ auth: AuthClient; clientOptions: WorkspaceClientOptions["clientOptions"] }> {
  const { clientOptions, ...authOptions } = source;
  return {
    auth: await createAuthClient(authOptions),
    clientOptions,
  };
}

function wrapExistingWorkspaceClient(
  client: WorkspaceClient,
  options: ExistingClientContextOptions = {},
): WorkspaceClient {
  const state = workspaceFetchState();
  const existing = state.proxies.get(client);
  if (existing) return existing as WorkspaceClient;

  const origin = memoizedAsync(async () => workspaceOrigin(await client.getHost()));
  const workspaceId = memoizedAsync(async () => {
    if (options.workspaceId !== undefined) return options.workspaceId;
    return configuredWorkspaceId(await origin());
  });
  return wrapWorkspaceClient(client, {
    origin,
    async headers() {
      const resolved = await workspaceId();
      const headers: Record<string, string> = {};
      if (resolved) headers[WORKSPACE_ID_HEADER] = resolved;
      return headers;
    },
  });
}

function wrapWorkspaceClient(
  client: WorkspaceClient,
  context: WorkspaceCallContext,
): WorkspaceClient {
  const state = workspaceFetchState();
  return proxyCallSurface(state, client, context) as WorkspaceClient;
}

function workspaceFetchState(): WorkspaceFetchState {
  const target = globalThis as GlobalWithWorkspaceFetchState;
  const existing = target[WORKSPACE_FETCH_STATE];
  if (existing) {
    installCallerContextPatch(existing);
    return existing;
  }

  const storage = new AsyncLocalStorage<WorkspaceCallContext | undefined>();
  const state = {
    fetch: globalThis.fetch,
    storage,
    proxies: new WeakMap<object, object>(),
    callerContextPatched: false,
  } as WorkspaceFetchState;
  state.wrapper = new Proxy(state.fetch, {
    apply: (_target, _receiver, [input, init]) => authenticatedFetch(state, input, init),
  });
  target[WORKSPACE_FETCH_STATE] = state;
  globalThis.fetch = state.wrapper;
  installCallerContextPatch(state);
  return state;
}

async function authenticatedFetch(
  state: WorkspaceFetchState,
  input: Parameters<typeof globalThis.fetch>[0],
  init?: Parameters<typeof globalThis.fetch>[1],
): Promise<Response> {
  const context = state.storage.getStore();
  if (!context) return state.fetch(input, init);

  const request =
    input instanceof Request
      ? new Request(input, init)
      : new Request(input instanceof URL ? input.href : input, init);
  if (workspaceOrigin(request.url) !== (await outsideCallScope(state, () => context.origin()))) {
    return state.fetch(input, init);
  }

  const headers = new Headers(request.headers);
  let changed = false;
  const scoped = await outsideCallScope(state, () => context.headers(request.signal));
  for (const [name, value] of Object.entries(scoped)) {
    if (headers.get(name) !== value) {
      headers.set(name, value);
      changed = true;
    }
  }
  return changed ? state.fetch(new Request(request, { headers })) : state.fetch(input, init);
}

/**
 * Resolve a client's own origin or credential without its call scope.
 *
 * A token renewal sends its request to the workspace origin while it holds the
 * credential lock. Inside the scope, that request would ask for the same
 * credential and wait on the lock forever.
 */
function outsideCallScope<T>(state: WorkspaceFetchState, operation: () => T): T {
  return state.storage.run(undefined, operation);
}

function proxyCallSurface(
  state: WorkspaceFetchState,
  target: object,
  context: WorkspaceCallContext,
): object {
  const existing = state.proxies.get(target);
  if (existing) return existing;

  const methods = new Map<PropertyKey, Function>();
  const proxy = new Proxy(target, {
    get(current, property) {
      const value = Reflect.get(current, property, current);
      if (typeof value === "function") {
        const existingMethod = methods.get(property);
        if (existingMethod) return existingMethod;
        const method =
          property === "authenticate"
            ? async (...args: unknown[]) => {
                await state.storage.run(context, () => Reflect.apply(value, current, args));
                const headers = args[0];
                if (!(headers instanceof Headers)) return;
                const scoped = await outsideCallScope(state, () => context.headers());
                for (const [name, headerValue] of Object.entries(scoped)) {
                  headers.set(name, headerValue);
                }
              }
            : (...args: unknown[]) =>
                state.storage.run(context, () =>
                  wrapCallResult(state, context, Reflect.apply(value, current, args)),
                );
        methods.set(property, method);
        return method;
      }
      return isProxyableObject(value) ? proxyCallSurface(state, value, context) : value;
    },
  });
  state.proxies.set(target, proxy);
  state.proxies.set(proxy, proxy);
  return proxy;
}

function wrapCallResult(
  state: WorkspaceFetchState,
  context: WorkspaceCallContext,
  value: unknown,
): unknown {
  if (isAsyncIterable(value)) return proxyAsyncIterable(state, value, context);
  if (isPromiseLike(value)) {
    return value.then((resolved) => wrapCallResult(state, context, resolved));
  }
  return isCallSurface(value) ? proxyCallSurface(state, value, context) : value;
}

function proxyAsyncIterable(
  state: WorkspaceFetchState,
  iterator: AsyncIterable<unknown>,
  context: WorkspaceCallContext,
): AsyncIterable<unknown> {
  const existing = state.proxies.get(iterator);
  if (existing) return existing as AsyncIterable<unknown>;

  let proxy: AsyncIterable<unknown>;
  proxy = new Proxy(iterator, {
    get(current, property) {
      const value = Reflect.get(current, property, current);
      if (property === Symbol.asyncIterator && typeof value === "function") {
        return (...args: unknown[]) => {
          const resolved = state.storage.run(context, () => Reflect.apply(value, current, args));
          return resolved === current
            ? proxy
            : proxyAsyncIterable(state, resolved as AsyncIterable<unknown>, context);
        };
      }
      if (
        (property === "next" || property === "return" || property === "throw") &&
        typeof value === "function"
      ) {
        return (...args: unknown[]) =>
          state.storage.run(context, () => Reflect.apply(value, current, args));
      }
      if (property === "then" && typeof value === "function") {
        return (onFulfilled: unknown, onRejected: unknown) =>
          state.storage.run(context, () =>
            Reflect.apply(value, current, [
              (resolved: unknown) => {
                const wrapped = wrapCallResult(state, context, resolved);
                return typeof onFulfilled === "function"
                  ? Reflect.apply(onFulfilled, undefined, [wrapped])
                  : wrapped;
              },
              onRejected,
            ]),
          );
      }
      if (typeof value === "function") {
        return (...args: unknown[]) =>
          state.storage.run(context, () => Reflect.apply(value, current, args));
      }
      return value;
    },
  });
  state.proxies.set(iterator, proxy);
  state.proxies.set(proxy, proxy);
  return proxy;
}

/**
 * Wrap the caller-context factory that is installed at first use.
 *
 * The captured factory is always invoked first, so a compatibility patch that
 * was already present remains the owner of caller construction. If another
 * library replaces the factory later, this module does not replace it again.
 */
function installCallerContextPatch(state: WorkspaceFetchState): void {
  if (state.callerContextPatched) return;
  const createCallerContext = ServiceContext.createCallerContext;
  ServiceContext.createCallerContext = function patchedCreateCallerContext(...args) {
    const caller = Reflect.apply(createCallerContext, ServiceContext, args);
    const client = wrapExistingWorkspaceClient(caller.client, {
      workspaceId: caller.workspaceId,
    });
    if (client === caller.client) return caller;
    return Object.freeze({ ...caller, client });
  };
  state.callerContextPatched = true;
}

function configuredWorkspaceId(origin: string): string | undefined {
  const workspaceIds = new Set<string>();
  const environmentHost = process.env.DATABRICKS_HOST;
  if (
    environmentHost &&
    process.env.DATABRICKS_WORKSPACE_ID &&
    workspaceOrigin(environmentHost) === origin
  ) {
    workspaceIds.add(process.env.DATABRICKS_WORKSPACE_ID);
  }
  for (const profile of listProfiles()) {
    if (profile.host && profile.workspaceId && workspaceOrigin(profile.host) === origin) {
      workspaceIds.add(profile.workspaceId);
    }
  }
  if (workspaceIds.size > 1) {
    throw new Error(`Multiple Databricks workspace IDs are configured for ${origin}`);
  }
  return workspaceIds.values().next().value;
}

function memoizedAsync<T>(operation: () => T | Promise<T>): () => Promise<Awaited<T>> {
  let pending: Promise<Awaited<T>> | undefined;
  return () => {
    pending ??= Promise.resolve(operation()).catch((error) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };
}

function workspaceOrigin(host: string): string {
  const normalized = /^https?:\/\//i.test(host) ? host : `https://${host}`;
  return new URL(normalized).origin;
}

function headerValue(headers: Readonly<Record<string, string>>, name: string): string | undefined {
  const expected = name.toLowerCase();
  return Object.entries(headers).find(([key]) => key.toLowerCase() === expected)?.[1];
}

function isAuthClient(value: AuthClient | DatabricksAuthOptions): value is AuthClient {
  return (
    typeof value === "object" &&
    value !== null &&
    "headers" in value &&
    typeof value.headers === "function" &&
    "host" in value &&
    typeof value.host === "string"
  );
}

function isWorkspaceClient(
  value: WorkspaceClientOptions | AuthClient | WorkspaceClient,
): value is WorkspaceClient {
  return (
    typeof value === "object" &&
    value !== null &&
    "getHost" in value &&
    typeof value.getHost === "function" &&
    "authenticate" in value &&
    typeof value.authenticate === "function" &&
    "request" in value &&
    typeof value.request === "function"
  );
}

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    "then" in value &&
    typeof value.then === "function"
  );
}

function isAsyncIterable(value: unknown): value is AsyncIterable<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    Symbol.asyncIterator in value &&
    typeof value[Symbol.asyncIterator] === "function"
  );
}

function isCallSurface(value: unknown): value is object {
  if (!isProxyableObject(value)) return false;
  let owner: object | null = value;
  while (owner && owner !== Object.prototype) {
    for (const property of Reflect.ownKeys(owner)) {
      if (property === "constructor") continue;
      if (typeof Reflect.getOwnPropertyDescriptor(owner, property)?.value === "function") {
        return true;
      }
    }
    owner = Reflect.getPrototypeOf(owner);
  }
  return false;
}

function isProxyableObject(value: unknown): value is object {
  return (
    typeof value === "object" &&
    value !== null &&
    Object.prototype.toString.call(value) === "[object Object]"
  );
}

function bearerToken(authorization: string): string {
  const match = /^Bearer\s+(.+)$/i.exec(authorization);
  if (!match?.[1]) throw new Error("Databricks authentication did not return a bearer token");
  return match[1];
}
