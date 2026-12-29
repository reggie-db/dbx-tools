/** Browser session operations that do not require the sign-in client. */
import { browserLocation } from "./_browser-location.ts";
import {
  AUTH_BASE_PATH,
  type AuthStatus,
  authLogoutResultSchema,
  authStatusSchema,
} from "./auth.ts";

/** Read the current browser session status from the shared auth endpoint. */
export async function getAuthStatus(): Promise<AuthStatus> {
  const response = await fetch(`${AUTH_BASE_PATH}/status`, { credentials: "include" });
  if (!response.ok) throw new Error(`Auth status failed with ${response.status}`);
  const result = authStatusSchema.safeParse(await response.json());
  if (!result.success) throw new Error("Auth status returned an invalid response");
  return result.data;
}

/** End the current browser session and follow the server's same-origin redirect. */
export async function logout(): Promise<boolean> {
  const response = await fetch(`${AUTH_BASE_PATH}/logout`, {
    method: "POST",
    credentials: "include",
  });
  const result = authLogoutResultSchema.safeParse(await response.json());
  if (!response.ok || !result.success || !result.data.ok) return false;
  browserLocation()?.assign(result.data.redirectTo);
  return true;
}
