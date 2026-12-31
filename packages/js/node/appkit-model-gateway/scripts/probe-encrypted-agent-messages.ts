/**
 * Probe which models and upstream routes read Codex encrypted agent messages
 * in each profile's workspace, and record the result in the gateway's local
 * probe file (`~/.dbx-tools/model-gateway/encrypted-agent-messages.json`).
 *
 * Codex sends a subagent's task as an `agent_message` whose payload the parent
 * model's backend encrypted. This script takes one such message from a Codex
 * rollout whose task has a known answer, sends it on every direct Responses
 * route of every chat model for each profile, and records the routes whose
 * reply contains the answer. The gateway reads the file on its next catalogue
 * load and uses a route only when every workspace serving the model passed.
 *
 * The ciphertext is sent upstream unchanged and is never printed or written.
 *
 * Usage:
 *   bun packages/js/node/appkit-model-gateway/scripts/probe-encrypted-agent-messages.ts \
 *     --rollout ~/.codex/sessions/.../rollout-....jsonl --expect 187863 \
 *     --profile PROFILE_A --profile PROFILE_B [--model id ...] [--dry-run]
 */

import { readFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { parseArgs } from "node:util";
import { createWorkspaceClient } from "@dbx-tools/appkit";
import type { UpstreamProtocol } from "@dbx-tools/shared-model-gateway";

import {
  ENCRYPTED_AGENT_MESSAGE_PROBE_FILE,
  readEncryptedAgentMessageProbe,
  workspaceKey,
  writeEncryptedAgentMessageProbe,
} from "../src/_encrypted-agent-messages.ts";
import { DatabricksModelRegistry } from "../src/registry.ts";
import { requestedFeatures, responsesRoutes } from "../src/router.ts";
import { fetchDatabricks } from "../src/transport.ts";

const CONCURRENCY = 6;
const TIMEOUT_MS = 90_000;

const { values } = parseArgs({
  options: {
    rollout: { type: "string" },
    expect: { type: "string" },
    producer: { type: "string" },
    profile: { type: "string", multiple: true },
    model: { type: "string", multiple: true },
    file: { type: "string", default: ENCRYPTED_AGENT_MESSAGE_PROBE_FILE },
    "dry-run": { type: "boolean", default: false },
  },
});
if (!values.rollout || !values.expect || !values.profile?.length) {
  throw new Error("--rollout, --expect and at least one --profile are required");
}
const expected = values.expect;

const rows = (await readFile(values.rollout, "utf8"))
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line) as { type?: string; payload?: Record<string, unknown> });
const item = rows.find(
  (row) =>
    row.type === "response_item" &&
    row.payload?.type === "agent_message" &&
    Array.isArray(row.payload.content) &&
    row.payload.content.some(
      (part: unknown) => typeof part === "object" && part !== null && "encrypted_content" in part,
    ),
)?.payload;
if (!item) throw new Error("The rollout has no agent_message with encrypted content");
const { internal_chat_message_metadata_passthrough: _metadata, ...message } = item;
const body = { input: [message], stream: false, max_output_tokens: 256 };
const features = requestedFeatures(body);
if (!features.encryptedAgentMessages) throw new Error("The captured message is not encrypted");

/** Passing routes by workspace origin, then model id. */
const passed = new Map<string, Map<string, Set<UpstreamProtocol>>>();
const probedModels = new Map<string, Set<string>>();

for (const profile of values.profile) {
  const client = await createWorkspaceClient({ profile });
  const workspace = workspaceKey(String(await client.getHost()));
  const registry = new DatabricksModelRegistry({ client });
  try {
    const targets = (await registry.list()).filter(
      (target) =>
        target.capabilities.chat &&
        !target.capabilities.embeddings &&
        (!values.model?.length || values.model.includes(target.id)),
    );
    const models = probedModels.get(workspace) ?? new Set<string>();
    for (const target of targets) models.add(target.id);
    probedModels.set(workspace, models);
    const jobs = targets.flatMap((target) =>
      responsesRoutes({ clientProtocol: "openai-responses", features, target })
        .filter((route) => route.upstreamProtocol !== "ai-sdk")
        .map((route) => ({ target, route })),
    );
    let next = 0;
    await Promise.all(
      Array.from({ length: CONCURRENCY }, async () => {
        while (next < jobs.length) {
          const { target, route } = jobs[next++]!;
          const outcome = await send(route, client);
          if (outcome.passed) {
            const byModel = passed.get(workspace) ?? new Map<string, Set<UpstreamProtocol>>();
            byModel.set(
              target.id,
              (byModel.get(target.id) ?? new Set()).add(route.upstreamProtocol),
            );
            passed.set(workspace, byModel);
          }
          console.log(
            `${outcome.passed ? "PASS" : "fail"} ${profile} ${target.id} ${route.upstreamProtocol} ${outcome.detail}`,
          );
        }
      }),
    );
  } finally {
    await registry.close();
  }
}

/** Whether the reply contained the answer, and a short line describing it. */
type Outcome = { readonly passed: boolean; readonly detail: string };

async function send(
  route: Parameters<typeof fetchDatabricks>[0]["route"],
  client: Parameters<typeof fetchDatabricks>[0]["client"],
): Promise<Outcome> {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetchDatabricks({
        route,
        body,
        headers: new Headers({ originator: "codex_cli_rs" }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
        ...(client ? { client } : {}),
      });
      const text = await response.text();
      if (response.status === 429 && attempt < 3) {
        await sleep(15_000 * attempt);
        continue;
      }
      if (!response.ok) return { passed: false, detail: `${response.status} ${summary(text)}` };
      const answer = outputText(text);
      return { passed: answer.includes(expected), detail: summary(answer) };
    } catch (error) {
      return { passed: false, detail: summary(String(error)) };
    }
  }
}

function outputText(text: string): string {
  try {
    const parsed = JSON.parse(text) as { output?: Array<{ content?: Array<{ text?: string }> }> };
    return (parsed.output ?? [])
      .flatMap((entry) => entry.content ?? [])
      .map((part) => part.text ?? "")
      .join(" ");
  } catch {
    return text;
  }
}

/** One short line with any Fernet-shaped token removed. */
function summary(text: string): string {
  return text
    .replace(/gAAAA[\w=-]+/g, "<ciphertext>")
    .replace(/\s+/g, " ")
    .slice(0, 120);
}

// Replace each probed model's entry in each probed workspace; keep everything else.
const previous = readEncryptedAgentMessageProbe(values.file);
const workspaces: Record<string, Record<string, UpstreamProtocol[]>> = structuredClone(
  previous?.workspaces ?? {},
);
for (const [workspace, models] of probedModels) {
  const entry = { ...workspaces[workspace] };
  for (const model of models) {
    const routes = [...(passed.get(workspace)?.get(model) ?? [])].sort();
    if (routes.length > 0) entry[model] = routes;
    else delete entry[model];
  }
  workspaces[workspace] = Object.fromEntries(
    Object.entries(entry).sort(([a], [b]) => a.localeCompare(b)),
  );
}
const probe = {
  version: 1 as const,
  workspaces,
  probedAt: new Date().toISOString(),
  ...(values.producer ? { producer: values.producer } : {}),
};
console.log(JSON.stringify(probe, null, 2));
if (!values["dry-run"]) {
  writeEncryptedAgentMessageProbe(probe, values.file);
  console.log(`wrote ${values.file}`);
}
