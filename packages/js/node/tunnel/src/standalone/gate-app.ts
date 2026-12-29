/**
 * Standalone passwordless gate for the tunnel proxy. This path does not boot
 * AppKit. Workspace authentication is needed only for an opt-in JWT signing key.
 *
 * @module
 */

import { resolveAuthStorageConfig } from "@dbx-tools/auth-gate";
import {
  type AuthGateApi,
  type AuthGateConfig,
  authOrigin,
  createGateRuntimes,
  gateApi,
  resolveAuthGateConfig,
  resolveJwtVerifier,
} from "../auth.ts";
import { ensureEmailAvailable } from "../send-code.ts";
import { standaloneSigningKey } from "../signing-key.ts";

/** Boot a proxy gate without AppKit, persisting sessions and its signing key locally. */
export async function startGateApp(
  config: AuthGateConfig,
  jwt?: Pick<AuthGateApi, "verifyJwt">,
): Promise<AuthGateApi> {
  const configured = resolveAuthGateConfig(config);
  const verifyJwt = jwt ? jwt.verifyJwt : await resolveJwtVerifier(configured);
  const resolved = {
    ...configured,
    storage: configured.storage === "auto" ? ("sqlite" as const) : configured.storage,
  };
  if (!config.sendCode) await ensureEmailAvailable();
  const { key } = await standaloneSigningKey(
    resolveAuthStorageConfig(resolved).sqlitePath,
    resolved.sessionCutoffMs,
  );
  const origins = resolved.publicDomains.length
    ? resolved.publicDomains.map(authOrigin)
    : [authOrigin(resolved.publicDomain)];
  const runtimes = await createGateRuntimes(
    resolved,
    origins,
    key,
    undefined,
    config.authorizeIdentity,
    config.sendCode,
  );
  return gateApi(runtimes, verifyJwt);
}
