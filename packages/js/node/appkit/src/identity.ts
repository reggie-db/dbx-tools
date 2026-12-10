/**
 * Which Databricks identity a request's workspace calls run as.
 *
 * AppKit gives a plugin two identities: the ambient SERVICE context (the app's
 * own service principal) and a per-request USER context entered with
 * `asUser(req)`, which authenticates as the caller on-behalf-of (OBO). The
 * choice is one call, so the whole decision is "do we enter `asUser` for this
 * request".
 *
 * `asUser(req)` needs the OBO token the platform front door forwards on
 * {@link ACCESS_TOKEN_HEADER}. Measured against the installed AppKit, its
 * behavior when that header is absent depends ENTIRELY on `NODE_ENV`:
 *
 * | `NODE_ENV`    | no `x-forwarded-access-token`                        |
 * | ------------- | ---------------------------------------------------- |
 * | `development` | logs a warning, silently runs as the service principal |
 * | anything else | throws `AuthenticationError: Missing user token`      |
 *
 * That production throw is correct for an app behind the Databricks front door,
 * where a missing token means something is wrong. It is fatal for an app whose
 * traffic legitimately arrives WITHOUT one:
 *
 *   - a public tunnel (`@dbx-tools/tunnel`), where callers authenticate by
 *     email OTP and no OBO token exists to forward - the gate can prove WHO the
 *     caller is, but it cannot mint a Databricks credential for them;
 *   - any reverse proxy, webhook, or bot channel that authenticates its own way.
 *
 * Such an app must not run with `NODE_ENV=development` just to get the fallback:
 * that flag also relaxes secure cookies, AppKit's own dev affordances, and
 * `allowUnauthenticated` escape hatches. Hence {@link IdentityMode}:
 *
 *   - `"user"` - always OBO. Per-user attribution and per-user Genie / Unity
 *     Catalog row filters. Correct when every caller is a workspace member.
 *   - `"service-principal"` - always the app's own identity. Needs no OBO
 *     scopes and works for any caller, at the cost of per-user data scoping.
 *   - `"auto"` - OBO when the request actually carries a usable OBO token,
 *     the service principal otherwise. One deployment then serves BOTH doors
 *     correctly: front-door requests keep full per-user scoping, while tunnel /
 *     webhook requests degrade to the service principal instead of 500ing.
 *
 * `"auto"` decides per REQUEST, not per boot, because a single container serves
 * both doors at once - the tunnel gate and the platform front door share a port
 * (see `@dbx-tools/tunnel`). A boot-time flag would have to be wrong for one
 * of them.
 *
 * What the service principal does NOT change is WHO the request belongs to. The
 * caller's identity still arrives on {@link USER_ID_HEADER} /
 * {@link USER_EMAIL_HEADER}, so memory threads, cache namespaces, and trace
 * attribution stay per-user. Only the Databricks credential is shared.
 *
 * @module
 */

import { AsyncLocalStorage } from "node:async_hooks";
import { ConfigurationError, getCallerContext } from "@databricks/appkit";
import { configUtils } from "@dbx-tools/core";
import {
  trimToNull,
  ACCESS_TOKEN_HEADER,
  USER_ID_HEADER,
  USER_EMAIL_HEADER,
} from "@dbx-tools/shared-core";
import { context as otelContext } from "@opentelemetry/api";

/** Identity a request's Databricks calls run as. See the module docs. */
export type IdentityMode = "user" | "service-principal" | "auto";

/** Every accepted {@link IdentityMode}, in the order docs and schemas list them. */
export const IDENTITY_MODES: readonly IdentityMode[] = ["user", "service-principal", "auto"];

/**
 * Default mode. `"user"` keeps OBO the only identity unless an app opts in, so
 * adopting this option can never silently widen an existing app's data access.
 */
export const DEFAULT_IDENTITY_MODE: IdentityMode = "user";

/** The subset of `express.Request` this module reads - one header lookup. */
export interface HeaderBearing {
  header(name: string): string | undefined;
}

/**
 * Resolve a configured mode: explicit config value, then the first non-empty
 * variable among `envKeys`, then {@link DEFAULT_IDENTITY_MODE}.
 *
 * An unrecognized value throws rather than falling back. Falling back would
 * silently keep serving OBO - and the production `AuthenticationError` it
 * produces - to exactly the callers the option was set to accommodate, and a
 * typo (`"obo"`, `"sp"`) is the likeliest way to get one.
 */
export function resolveIdentityMode(
  configured: string | undefined,
  envKeys: string | readonly string[],
  field = "identity",
): IdentityMode {
  const raw = trimToNull(configured) ?? configUtils.text(envKeys, configUtils.ENV_ONLY);
  if (raw === undefined) return DEFAULT_IDENTITY_MODE;
  const mode = raw.toLowerCase() as IdentityMode;
  if (!IDENTITY_MODES.includes(mode)) {
    const names = typeof envKeys === "string" ? envKeys : envKeys.join(" / ");
    throw new ConfigurationError(
      `${field} must be one of ${IDENTITY_MODES.join(" | ")} (env: ${names})`,
      { context: { field, envVar: names, received: raw } },
    );
  }
  return mode;
}

/**
 * The OBO token on `req`, or `undefined`. Read through the same trim as every
 * other header, so a header present-but-blank (which some proxies emit for an
 * unset upstream value) counts as absent rather than as a token that fails at
 * the first Databricks call.
 */
export function requestAccessToken(req: HeaderBearing | undefined): string | undefined {
  return trimToNull(req?.header(ACCESS_TOKEN_HEADER)) ?? undefined;
}

/** The forwarded user id on `req`, or `undefined`. */
export function requestUserId(req: HeaderBearing | undefined): string | undefined {
  return trimToNull(req?.header(USER_ID_HEADER)) ?? undefined;
}

/** The forwarded user email on `req`, or `undefined`. */
export function requestUserEmail(req: HeaderBearing | undefined): string | undefined {
  return trimToNull(req?.header(USER_EMAIL_HEADER)) ?? undefined;
}

/**
 * Whether `req` should run its Databricks calls as the app service principal
 * rather than OBO.
 *
 * - `"service-principal"` -> always `true`.
 * - `"user"` -> always `false`, even with no token. The mode is an explicit
 *   assertion that every caller is OBO-capable, so a missing token is a real
 *   error and must surface as AppKit's `AuthenticationError` rather than being
 *   quietly downgraded to shared data access.
 * - `"auto"` -> `true` only when the request carries no usable OBO token.
 *
 * A request AppKit will not accept for OBO anyway (no token) can never be
 * served by entering `asUser`, so in `"auto"` mode the token check is the whole
 * decision: it is the same condition AppKit itself branches on, just resolved
 * before it can throw.
 */
export function useServicePrincipal(mode: IdentityMode, req?: HeaderBearing): boolean {
  if (mode === "service-principal") return true;
  if (mode === "user") return false;
  return requestAccessToken(req) === undefined;
}

/**
 * The async context this module loaded in: AppKit's service scope, before any
 * request opened a caller scope. {@link runAsServicePrincipal} runs work here.
 */
const serviceScope = AsyncLocalStorage.snapshot();

/**
 * Run app-owned work as the app's service principal from inside a caller scope.
 *
 * AppKit 0.106 keeps `postgres`, `database`, and `secret` resources app-only:
 * using them inside `appkit.asUser(req)` or `runInCallerContext` throws, and
 * AppKit offers no `asApp()` escape. A Mastra turn runs in the caller scope so
 * Genie, SQL, and serving calls use the user's OBO credential, which means a
 * tool reading the app's own Lakebase tables fails there. This runs `fn` in
 * the service scope captured at boot, so `fn` sees no caller context while the
 * rest of the turn keeps the user's identity. The active OpenTelemetry context
 * carries over, so spans stay in the turn's trace.
 *
 * Use it only for state the app owns, never to widen a user's data access: the
 * service principal's grants apply to everything `fn` does.
 *
 * @throws Error when this module first loaded inside a caller scope, so no
 *   service scope was captured.
 */
export function runAsServicePrincipal<T>(fn: () => T): T {
  const active = otelContext.active();
  return serviceScope(() => {
    if (getCallerContext()) {
      throw new Error(
        "runAsServicePrincipal has no service scope: @dbx-tools/appkit was first imported inside a caller scope",
      );
    }
    return otelContext.with(active, fn);
  });
}

/**
 * Wrap an app-owned handle, such as `appkit.lakebase` or its pool, so every
 * call through it runs with {@link runAsServicePrincipal}. Methods, returned
 * promises, and returned objects are wrapped too, so a pool client checked out
 * through the handle stays in the service scope. Build app stores on the
 * wrapped handle once at boot.
 */
export function asServicePrincipal<T>(handle: T): T {
  return _serviceScoped(handle, undefined, new WeakMap());
}

function _serviceScoped<T>(value: T, receiver: unknown, cache: WeakMap<object, unknown>): T {
  if (value instanceof Promise) {
    return value.then((result: unknown) => _serviceScoped(result, undefined, cache)) as T;
  }
  if (!_carriesBehavior(value)) return value;
  const target = value as object;
  // A method proxy is bound to its receiver, so only receiver-free values are shared.
  const cached = receiver === undefined ? cache.get(target) : undefined;
  if (cached) return cached as T;
  const proxy = new Proxy(target, {
    apply: (fn, thisArg, args) =>
      _serviceScoped(
        runAsServicePrincipal(() =>
          Reflect.apply(fn as (...args: unknown[]) => unknown, receiver ?? thisArg, args),
        ),
        undefined,
        cache,
      ),
    get: (object, key) => {
      const member: unknown = runAsServicePrincipal(() => Reflect.get(object, key, object));
      return _serviceScoped(member, typeof member === "function" ? object : undefined, cache);
    },
  });
  if (receiver === undefined) cache.set(target, proxy);
  return proxy as T;
}

/**
 * Whether a value can run code later and so needs the service scope: a
 * function, a class instance such as a pool or client, or a plain object with a
 * function-valued or getter property. Rows, arrays, dates, and buffers are data and pass
 * through unwrapped.
 */
function _carriesBehavior(value: unknown): boolean {
  if (typeof value === "function") return true;
  if (typeof value !== "object" || value === null) return false;
  if (Array.isArray(value) || value instanceof Date || ArrayBuffer.isView(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return true;
  // Read descriptors, not values: a getter may itself be a guarded AppKit handle.
  return Object.values(Object.getOwnPropertyDescriptors(value)).some(
    (descriptor) => descriptor.get !== undefined || typeof descriptor.value === "function",
  );
}
