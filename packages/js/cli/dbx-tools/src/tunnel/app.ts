/**
 * Standalone passwordless gate for the tunnel proxy. This path does not boot
 * AppKit or create a Databricks workspace client.
 *
 * @module
 */

import { resolveAuthStorageConfig } from "@dbx-tools/auth-gate";
import {
  type AuthGateApi,
  type AuthGateConfig,
  authOrigin,
  createGateRuntimes,
  ensureEmailAvailable,
  gateApi,
  resolveAuthGateConfig,
  standaloneSigningKey,
} from "@dbx-tools/tunnel";

/** Boot a proxy gate without AppKit, persisting sessions and its signing key locally. */
export async function startGateApp(config: AuthGateConfig): Promise<AuthGateApi> {
  const configured = resolveAuthGateConfig(config);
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
  return gateApi(runtimes);
}
