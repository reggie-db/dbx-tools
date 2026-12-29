/** Browser session operations that do not require the sign-in client. */
import { browserLocation } from "./_browser-location.ts";
import {
  AUTH_BASE_PATH,
  AUTH_GATE_SERVER_TIMING_NAME,
  type AuthStatus,
  authGateClientConfigSchema,
  authLogoutResultSchema,
  authStatusSchema,
} from "./auth.ts";

interface NavigationTimingEntry {
  readonly serverTiming?: ReadonlyArray<{ readonly name?: string }>;
}

/** True when the document response carried the standalone tunnel auth gate timing marker. */
export function hasAuthGateServerTiming(): boolean {
  const perf = (
    globalThis as unknown as {
      performance?: { getEntriesByType?: (type: string) => ReadonlyArray<NavigationTimingEntry> };
    }
  ).performance;
  if (!perf || typeof perf.getEntriesByType !== "function") return false;
  return perf
    .getEntriesByType("navigation")
    .some((entry) =>
      entry.serverTiming?.some((metric) => metric.name === AUTH_GATE_SERVER_TIMING_NAME),
    );
}

/**
 * Resolve the auth gate base path when an AppKit `authGate` plugin config or a
 * standalone tunnel proxy advertises the gate. Returns `undefined` when no auth
 * gate is mounted so browser clients do not issue 404 status probes.
 */
export function resolveAuthGateBasePath(pluginConfig?: unknown): string | undefined {
  const parsed = authGateClientConfigSchema.safeParse(pluginConfig);
  if (parsed.success) return parsed.data.enabled ? parsed.data.basePath : undefined;
  return hasAuthGateServerTiming() ? AUTH_BASE_PATH : undefined;
}

/** Read the current browser session status from the shared auth endpoint. */
export async function getAuthStatus(basePath = AUTH_BASE_PATH): Promise<AuthStatus> {
  const response = await fetch(`${basePath}/status`, { credentials: "include" });
  if (!response.ok) throw new Error(`Auth status failed with ${response.status}`);
  const result = authStatusSchema.safeParse(await response.json());
  if (!result.success) throw new Error("Auth status returned an invalid response");
  return result.data;
}

/** End the current browser session and follow the server's same-origin redirect. */
export async function logout(basePath = AUTH_BASE_PATH): Promise<boolean> {
  const response = await fetch(`${basePath}/logout`, {
    method: "POST",
    credentials: "include",
  });
  const result = authLogoutResultSchema.safeParse(await response.json());
  if (!response.ok || !result.success || !result.data.ok) return false;
  browserLocation()?.assign(result.data.redirectTo);
  return true;
}
