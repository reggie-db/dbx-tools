/**
 * Locally probed support for Codex encrypted agent messages.
 *
 * Codex sends a subagent's task as an `agent_message` whose payload the parent
 * model's backend encrypted. Only a backend that holds the same key can read
 * it, and that differs by workspace as well as by model and route. The probe
 * script (`scripts/probe-encrypted-agent-messages.ts`) records the routes that
 * read a captured message in a local file; this module reads that file. A
 * workspace, model or route without a passing probe is unsupported.
 *
 * @module
 */

import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  EncryptedAgentMessageProbeSchema,
  type EncryptedAgentMessageProbe,
  type UpstreamProtocol,
} from "@dbx-tools/shared-model-gateway";

/** Default probe file, beside the gateway token. */
export const ENCRYPTED_AGENT_MESSAGE_PROBE_FILE = join(
  homedir(),
  ".dbx-tools",
  "model-gateway",
  "encrypted-agent-messages.json",
);

const cache = new Map<
  string,
  { readonly mtimeMs: number; readonly probe?: EncryptedAgentMessageProbe }
>();

/** The probe record at `path`, or undefined when it is missing or invalid. Rereads after a change. */
export function readEncryptedAgentMessageProbe(
  path: string = ENCRYPTED_AGENT_MESSAGE_PROBE_FILE,
): EncryptedAgentMessageProbe | undefined {
  let mtimeMs: number;
  try {
    mtimeMs = statSync(path).mtimeMs;
  } catch {
    cache.delete(path);
    return undefined;
  }
  const cached = cache.get(path);
  if (cached?.mtimeMs === mtimeMs) return cached.probe;
  let probe: EncryptedAgentMessageProbe | undefined;
  try {
    const parsed = EncryptedAgentMessageProbeSchema.safeParse(
      JSON.parse(readFileSync(path, "utf8")),
    );
    probe = parsed.success ? parsed.data : undefined;
  } catch {
    probe = undefined;
  }
  cache.set(path, { mtimeMs, ...(probe ? { probe } : {}) });
  return probe;
}

/** Write `probe` to `path`, creating its directory. */
export function writeEncryptedAgentMessageProbe(
  probe: EncryptedAgentMessageProbe,
  path: string = ENCRYPTED_AGENT_MESSAGE_PROBE_FILE,
): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(
    path,
    `${JSON.stringify(EncryptedAgentMessageProbeSchema.parse(probe), null, 2)}\n`,
  );
  cache.delete(path);
}

/** Workspace origin used as the probe record's key. */
export function workspaceKey(host: string): string {
  try {
    return new URL(/^https?:\/\//i.test(host) ? host : `https://${host}`).origin;
  } catch {
    return host;
  }
}

/**
 * Routes on which `model` reads encrypted agent messages in every workspace in
 * `hosts`. Empty when any workspace lacks a passing probe, so profile failover
 * never moves such a request to a backend that cannot read it.
 */
export function encryptedAgentMessageRoutes(
  probe: EncryptedAgentMessageProbe | undefined,
  hosts: readonly string[],
  model: string,
): UpstreamProtocol[] {
  if (!probe || hosts.length === 0) return [];
  const [first, ...rest] = hosts.map((host) => probe.workspaces[workspaceKey(host)]?.[model] ?? []);
  return first!.filter((route) => rest.every((routes) => routes.includes(route)));
}
