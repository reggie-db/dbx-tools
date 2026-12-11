---
id: doc-382
title: OpenCode prototype implementation snapshot 1
type: other
created_date: '2026-12-11T22:58:16Z'
updated_date: '2026-12-11T22:58:17Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `packages/opencode/.gitignore`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `c729300910841e3c9fe3441490b865463f7e59ac5839a3a02a980297fe12114e`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````text
node_modules/
events/
````

## Original: `packages/opencode/README.md`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `82b60f986154472d542e57108ed73cb2c589d55c4d541c515b288f52c209663c`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````markdown
# OpenCode Databricks AI Decide

Experimental standalone OpenCode 2.4.5 server plugin. Uses OpenCode's existing
Databricks provider, public asynchronous model resolver and native Responses
driver. No Paseo runtime, proxy, custom agent, UI, history store, tool allowlist
or filesystem sandbox is introduced. Existing OpenCode permissions and MCP
configuration remain in effect.

## Try the configured workspace

```sh
cd /Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace
opencode --standalone --auto
```

Only that workspace's `opencode.json` loads this plugin. The explicit `DEFAULT`
profile there was resolved for this experiment; it is not the package default.
The workspace defaults to `databricks/auto`; select another policy or pinned
model in OpenCode's normal model picker. `--standalone` uses a private server
instead of reusing your running background service.
`--auto` uses OpenCode's native auto-approval; explicit native denials still
apply. Omit it to keep normal approval prompts. The plugin adds no permission
rules, tool/MCP filtering or filesystem restrictions.
No global OpenCode, Codex, Claude or Paseo configuration was changed by this
standalone integration. Paseo and browser apps were not launched. Test scripts
started and stopped only their own temporary OpenCode servers.

Available policies: `auto`, `fast`, `economy`, `deep`, `auto-gpt`, `auto-claude`.
Actual catalog model IDs are also registered under `databricks`; selecting one
bypasses AI Decide. Policies route within the single Databricks provider.

For native family-specific editing tools, prefer `auto-gpt` or `auto-claude`.
The generic policies deliberately retain OpenCode's generic edit/write snapshot:
OpenCode selects the snapshot **before** its resolver runs.

## Install in another workspace

Install this directory's locked dependencies with the machine's configured
corporate registries:

```sh
bun install --frozen-lockfile
bun run typecheck
bun run test
```

Add a plugin entry to the destination workspace's `opencode.json`:

```json
{
  "model": "databricks/auto",
  "plugins": [{
    "package": "/absolute/path/to/this/package",
    "options": { "profile": "YOUR_CONFIGURED_PROFILE" }
  }],
  "warming": false
}
```

Alternatively omit `profile` and explicitly set `DATABRICKS_CONFIG_PROFILE`,
or set both `DATABRICKS_HOST` and `DATABRICKS_TOKEN`. Credentials are acquired
through `@dbx-tools/auth`; headers are refreshed before inference and routing.
No implicit CLI-default profile is selected.

Optional endpoint environment variables:

```sh
export DATABRICKS_AI_DECIDE_URL="https://YOUR_WORKSPACE/api/2.0/ai-functions/ai-decide"
export DATABRICKS_RESPONSES_BASE_URL="https://YOUR_WORKSPACE/ai-gateway/mlflow/v1"
```

Overrides must be HTTPS on the authenticated workspace origin, without embedded
credentials. All model inference uses `/responses`, with actual `system.ai.*`
service aliases from the catalog. No model names, prices or windows are fixed in
the registry.

## Routing and affinity

| Option | Default | Behavior |
|---|---|---|
| `mode` | `adaptive` | Compare at a new user turn; ask AI Decide to retain affinity unless switching has meaningful benefit |
| `mode: "turn"` | | Resolve once per admitted user message |
| `mode: "session"` | | Retain a valid model across turns |
| `mode: "step"` | | Resolve each primary step; more overhead and potential cache loss |
| `family` | `all` | `all`, `openai`, or `anthropic` |
| `allowedModels` | absent | Optional explicit routing inventory |
| `routingTimeoutMs` | `7000` | Routing timeout; failure surfaces before primary inference |
| `auxiliaryModel` | absent | Explicit real model for title generation |
| `traceContent` | `false` | Opt into full native event/request tracing |
| `logDirectory` | `.opencode/databricks-routing` | Relative to the selected workspace |

`DATABRICKS_ROUTING_MODE` and `DATABRICKS_ROUTING_LOG_DIRECTORY` configure the
corresponding options. `auto-gpt` and `auto-claude` override the family policy.

The router filters current workspace access, registered inventory, text/tool
support, known input/output/context limits and requested family. It presents a
small cross-tier shortlist to GA AI Decide v2. Choice descriptions include
catalog descriptions, prices and domain ranks; the state also includes
dated latency measurements, capabilities, conversation excerpts, consequences
and estimated context. Combined state/questions stay within the 32 KiB UTF-8
budget. Unknown or ineligible router choices are rejected.

Affinity is persisted with native plugin storage per actual session, including
independent child sessions. Primary tool-loop continuations reuse the decision.
Titles use an inexpensive eligible real model; transient generation reuses
existing affinity. Configure a real summary model through native
`agents.compaction.model`. No AI Decide call is made for native warming.

Context estimates are routing heuristics, not provider occupancy. If all models
fail that heuristic, the resolver hands the accessible model with the largest
effective input window to OpenCode's native preflight instead of blocking
compaction. No normal route is persisted for that handoff. Native request
accounting, output fitting and summary compaction remain authoritative. If
automatic compaction is disabled, native overflow recovery is also disabled.
The router sees bounded user/assistant text, summaries and tool result excerpts,
not native reasoning, replay data, system/skill instructions or raw tool inputs.
These remain in OpenCode's own inference context.

## Compaction and cache warming

Native portable summary compaction is selected for routed and real models;
native provider-specific compaction is not enabled. The example uses native
automatic/background compaction, 15k recent-token retention and a 20% reserve.
The test workspace sets native `agents.compaction.model` to the accessible
Sonnet model tested below. The plugin does not keep a second compaction model
setting or hardcode that choice in the registry.

Accelerated automatic compaction, four exact engineering-state fields:

| Summarizer | Exact recall | Threshold turn, including summary and next reply | Native summary cost estimate |
|---|---|---:|---:|
| GPT-5.4 nano, active/economy | Failed in both trials | See result JSON | Native rate metadata incomplete |
| Claude Sonnet 5.5 | Passed | 5.88 s | $0.160838 |
| Claude Opus 5.5 | Passed | 67.62 s | $0.322140 |

Sonnet and Opus each received about 78.5k summary input tokens. These are
single trials with public ledger text and a process-local reserve that triggers
early; they are not a provider-hard-limit or sustained engineering-quality test.
Manual Claude summary compaction also retained the fields across a switch back
to GPT. An earlier ambiguous task-label trial invented repository work and
performed reads. Negative results remain saved. Successful compaction events
alone do not establish summary fidelity.

Native warming works mechanically and preserves routing affinity, but the
bounded test wrote another 56,627 cache tokens without additional read tokens.
Its tool prefix differed from the primary request in this machine's configured
OpenCode environment. Warming stays off; no periodic traffic is installed.

## Events and stats

Private JSONL logs use 0700 directories and 0600 files. The configured test
workspace explicitly enables full tracing at:

```text
/Users/reggie.pierce/Projects/dbx-lakebrain/.scratch/ai-decide-workspace/.opencode/databricks-routing/
```

Metadata includes routing confidence, actual rationale if provided, router and
preparation latency, requested/resolved model, switches, native first-token and
total step timings, normalized token/cache counters and compaction/child events.
For a concise live view from the test workspace:

```sh
tail -f .opencode/databricks-routing/$(date -u +%F).jsonl |
  jq -c 'select(.type == "routing.decision" or .type == "inference.ended" or .type == "compaction.ended")'
```

Full tracing also contains prompts, tool inputs/results and request bodies:
keep those files local. Known credentials and authorization fields are redacted;
this is not a general-purpose content DLP system.

Native cost `0` can mean missing native rate metadata. Telemetry supplies
separate catalog short/long cost scenarios when enough rates exist, including
cache reads/writes and reasoning output. They are not billed-cost claims.
Unavailable raw protocol metrics remain absent; native normalized counters may
use zero for missing details.

Example decision:

```text
AI Decide → Claude Sonnet 5.5 · confidence 0.52 · 251 ms
```

No reasoning text was returned in the measured AI Decide calls; it remains
`null`. This package currently records details in files, **not an expandable
chat timeline item**. It does not inject routing diagnostics into model history.

## Reproducible probes

From this directory, pass an explicitly resolved profile:

```sh
bun scripts/responses-spike.ts --profile YOUR_PROFILE
bun scripts/benchmark-routing.ts --profile YOUR_PROFILE
bun scripts/benchmark-native.ts --profile YOUR_PROFILE --workspace /absolute/test/workspace --smoke
bun scripts/benchmark-native.ts --profile YOUR_PROFILE --workspace /absolute/test/workspace --subagent
bun scripts/benchmark-native.ts --profile YOUR_PROFILE --workspace /absolute/test/workspace --warming --output events/native-warming.json
bun scripts/benchmark-native.ts --profile YOUR_PROFILE --workspace /absolute/test/workspace --auto-compaction --rows 900 --compaction-strategy quality --output events/compaction-quality.json
bun scripts/benchmark-native.ts --profile YOUR_PROFILE --workspace /absolute/test/workspace --auto-compaction --rows 900 --compaction-model YOUR_ACCESSIBLE_REAL_MODEL --output events/compaction-selected.json
```

Native benchmarks own and stop only their temporary server, archive their
sessions, keep server credentials in memory, and use public test text. Warming
and accelerated compaction settings are process-local. `current`, `economy` and
`quality` compare summarizer selection; strict recall failures exit nonzero.
The accelerated reserve test is not a near-provider-hard-limit certification.

Measured results and source/compatibility notes are in the
[research bundle](../../../docs/research/opencode-databricks-routing/index.md).

## Verified and remaining

Verified: frozen standalone installation, strict TypeScript and 17 deterministic
tests; both proprietary GPT and Claude on Unified Responses; text and
streaming; native shell tool loop; cross-family completed-tool replay; manual
portable compaction and recall; independently routed native child and parent
completion; reported GPT cache reads and switch-back reuse; one native warming
attempt; catalog-backed route decisions; Sonnet/Opus exact-recall automatic
compaction in the bounded test.

Not acceptance-complete: sustained auto-compaction fidelity, all model/MCP schemas,
parallel tools, images, structured output, reasoning-effort variants,
cancellation, safe cross-family inference retries/cooldowns, real task quality
and savings, cache retention/key controls, and Paseo child display. Existing
native retries remain same-model; the plugin does not replay partially executed
operations on another model.

Open-weight GPT and other model families are excluded pending protocol tests.
The GPT-OSS native smoke emitted empty streamed tool arguments. Native metadata
normalization already handles distinct-model encrypted reasoning; no custom
history sanitizer was added.
````

## Original: `packages/opencode/config.ts`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `a2a2a76790497d5df53f815cb4635f2a4fbf5d61ac3dd5900b7b51c400f7d34c`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````typescript
import { DatabricksOptionsSchema, parseOpts } from "@dbx-tools/shared-core";
import { z } from "zod";

export const PROVIDER_ID = "databricks";
export const RESPONSES_DRIVER = "@opencode/ai/providers/openai-compatible/responses";
// Non-credential bootstrap value: 2.4.5 requires a string key for this driver.
// Fresh workspace headers replace it before transport; never use it as auth.
export const AUTH_HOOK_MARKER = "databricks-authenticated-by-request-hook";
export const POLICIES = ["auto", "fast", "economy", "deep", "auto-gpt", "auto-claude"] as const;
export type Policy = typeof POLICIES[number];
export const ConfigSchema = DatabricksOptionsSchema.pick({ profile: true, host: true, accessToken: true }).extend({
  responsesBaseURL: z.url().optional().meta({ env: "DATABRICKS_RESPONSES_BASE_URL" }),
  decideURL: z.url().optional().meta({ env: "DATABRICKS_AI_DECIDE_URL" }),
  mode: z.enum(["adaptive", "turn", "session", "step"]).default("adaptive").meta({ env: "DATABRICKS_ROUTING_MODE" }),
  logDirectory: z.string().default(".opencode/databricks-routing").meta({ env: "DATABRICKS_ROUTING_LOG_DIRECTORY" }),
  traceContent: z.coerce.boolean().default(false),
  routingTimeoutMs: z.coerce.number().int().positive().default(7_000),
  family: z.enum(["all", "openai", "anthropic"]).default("all"),
  allowedModels: z.array(z.string()).optional(),
  auxiliaryModel: z.string().optional(),
}).strict();
export type Config = z.output<typeof ConfigSchema>;

export function configure(options: Record<string, unknown> = {}, environment = process.env): Config {
  // Installed core 0.11.53 predates resolveOpts. Its public browser-safe owner
  // parseOpts resolves schema metadata; final parse applies defaults/strictness.
  ConfigSchema.partial().parse(options);
  const config = ConfigSchema.parse(parseOpts(ConfigSchema, options, environment));
  if (!config.profile && !(config.host && config.accessToken)) {
    throw new Error("Configure an explicit Databricks profile or host and token; no implicit DEFAULT profile.");
  }
  return config;
}

export function workspaceURL(value: string, host: string): string {
  const url = new URL(value, host);
  if (url.origin !== new URL(host).origin || url.username || url.password ||
      url.search || url.hash || url.protocol !== "https:") {
    throw new Error("Databricks API URLs must be HTTPS on the authenticated workspace origin, without query credentials.");
  }
  return url.href.replace(/\/$/, "");
}

export function policyFor(id: string): Policy | undefined {
  return POLICIES.find(policy => policy === id);
}
````

## Original: `packages/opencode/context.test.ts`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `2ba9460cfd26f9b1905f0f839a7c3ebcda01a4f697bf46b678acdfe3be9f9db2`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````typescript
import { expect, test } from "bun:test";
import { routingMessages } from "./index.ts";
import type { Plugin } from "@opencode/plugin";

type Context = Awaited<ReturnType<Plugin.Context["session"]["context"]>>;

test("router uses native history and retains tool results for context sizing", () => {
  const native: Context = [
    { id: "user-1", type: "user", text: "Investigate the bug", time: { created: 0 } },
    { id: "system-1", type: "system", text: "Native context", time: { created: 0 } },
    { id: "assistant-1", type: "assistant", agent: "build",
      model: { providerID: "databricks", id: "actual-model" }, time: { created: 1 },
      content: [{ type: "text", text: "Read the code" }] },
    { id: "user-2", type: "user", text: "Fix it", time: { created: 2 } },
  ];
  const result = routingMessages(native, "Fix it");
  expect(result).toHaveLength(3);
  expect(result.at(-1)).toEqual({ role: "user", content: "Fix it" });
  expect(JSON.stringify(result)).not.toContain("Native context");
  expect(result[1]!.content).toBe("Read the code");
  expect(JSON.stringify(result)).not.toContain("actual-model");
  expect(native).toHaveLength(4);
});

test("resumed tool loop retains complete native context and ends with the current request", () => {
  const native: Context = [{
    id: "assistant-1", type: "assistant", agent: "build",
    model: { providerID: "databricks", id: "actual-model" }, time: { created: 1 },
    content: [{ type: "text", text: "x".repeat(20_000) }],
  }];
  const result = routingMessages(native, "Continue");
  expect(result[0]!.content.length).toBe(20_000);
  expect(result.at(-1)).toEqual({ role: "user", content: "Continue" });
});

test("routing projection excludes native reasoning, local metadata and snapshots but retains tool results", () => {
  const native: Context = [{
    id: "assistant-1", type: "assistant", agent: "build",
    model: { providerID: "databricks", id: "actual-model" }, time: { created: 1 },
    metadata: { snapshot: "LOCAL_SNAPSHOT", secret: "LOCAL_METADATA" },
    content: [
      { type: "reasoning", text: "PRIVATE_REASONING", native: { encrypted: "OPAQUE_PROOF" } },
      { type: "text", text: "I read the file", native: { provider: "REPLAY_STATE" } },
      { type: "tool", id: "call-1", name: "read", native: { proof: "TOOL_PROOF" }, time: { created: 1, completed: 2 },
        state: { status: "completed", input: { path: "src/router.ts" },
          content: [{ type: "text", text: "IMPORTANT_TOOL_RESULT" }],
          metadata: { snapshot: "LOCAL_TOOL_METADATA" } } },
    ],
  }];
  const before = JSON.stringify(native);
  const projected = JSON.stringify(routingMessages(native, "Fix it"));
  for (const excluded of ["LOCAL_SNAPSHOT", "LOCAL_METADATA", "PRIVATE_REASONING", "src/router.ts",
    "OPAQUE_PROOF", "REPLAY_STATE", "TOOL_PROOF", "LOCAL_TOOL_METADATA"]) expect(projected).not.toContain(excluded);
  for (const retained of ["I read the file", "read", "IMPORTANT_TOOL_RESULT", "Fix it"]) expect(projected).toContain(retained);
  expect(JSON.stringify(native)).toBe(before);
});
````

## Original: `packages/opencode/examples/opencode.jsonc`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `f6743750b0194cf03e7a8934d355a9087759a54739514fd4685f13b676a60e4b`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````jsonc
{
  "model": "databricks/auto",
  // Use an absolute package directory when this config lives elsewhere.
  "plugins": [{ "package": "/absolute/path/to/opencode-databricks-ai-decide" }],
  // Authentication is resolved by @dbx-tools/auth from explicit environment config.
  "compaction": {
    "auto": true,
    "background": true,
    "keep": { "tokens": 15000 },
    "buffer": "20%"
  },
  "warming": false,
  "agents": {
    // Choose a measured, accessible real summarizer; never hardcode it in the registry.
    "compaction": { "model": "databricks/{env:DATABRICKS_COMPACTION_MODEL}" },
    "explore": { "model": "databricks/auto-claude" }
  }
}
````

## Original: `packages/opencode/http.ts`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `44841a61dcbb3032c532f1a0fe7e8111d012f4b9bf80e4a0efb70d7202faa79e`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````typescript
import type { ModelServingConnection } from "@dbx-tools/dbx-model-catalog/browser";
import { z } from "zod";

export const DECIDE_PATH = "/api/2.0/ai-functions/ai-decide";
export type Auth = Pick<ModelServingConnection, "host"> & {
  headers(options: { login: false; signal?: AbortSignal }): Promise<Record<string, string>>;
};
export type Fetcher = (...args: Parameters<typeof fetch>) => ReturnType<typeof fetch>;

const Json = z.json();
const WireDecision = z.object({
  response: z.object({ answers: z.object({ model: z.object({
    type: z.literal("choice"), choice: z.string(),
    confidence: z.number().min(0).max(1).nullish(),
    explanation: z.string().nullish(), reasoning: z.string().nullish(), reason: z.string().nullish(),
  }).passthrough() }).passthrough() }).passthrough(),
}).passthrough();

export async function post(
  auth: Auth, path: string, body: unknown, signal: AbortSignal, fetcher: Fetcher = fetch,
) {
  signal.throwIfAborted();
  const response = await fetcher(new URL(path, auth.host), {
    method: "POST", redirect: "error",
    headers: { ...await auth.headers({ login: false, signal }), "content-type": "application/json" },
    // RN's ambient fetch types disagree with Node/Bun about onabort; at runtime
    // this server always passes the native AbortSignal to the native fetch.
    body: JSON.stringify(body), signal: signal as NonNullable<Parameters<typeof fetch>[1]>["signal"],
  });
  // Keep transport diagnostics bounded. Never log auth headers or request bodies.
  const raw: unknown = await response.json().catch(() => null);
  const envelope = z.object({ error_message: z.string().optional(), error_code: z.string().optional() }).safeParse(raw);
  if (!response.ok || envelope.success && envelope.data.error_message) {
    const detail = envelope.success ? envelope.data.error_message ?? envelope.data.error_code : null;
    throw new Error(`Databricks HTTP ${response.status}${detail ? `: ${detail.slice(0, 400)}` : ""}`);
  }
  if (raw === null) throw new Error("Databricks returned a non-JSON response.");
  return Json.parse(raw);
}

export function parseDecision(raw: unknown) {
  const answer = WireDecision.parse(raw).response.answers.model;
  return {
    choice: answer.choice, confidence: answer.confidence ?? null,
    explanation: answer.explanation ?? answer.reasoning ?? answer.reason ?? null,
    rawResponse: Json.parse(raw),
  };
}

````

## Original: `packages/opencode/index.ts`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `f6a123ba890a19fc71c10c08aa741c40d1b4755ba84152eeb648096de0df3e9a`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````typescript
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { createAuthClient } from "@dbx-tools/auth";
import { createModelCatalogClient } from "@dbx-tools/dbx-model-catalog/browser";
import { Plugin, Model } from "@opencode/plugin";
import { z } from "zod";
import { AUTH_HOOK_MARKER, configure, policyFor, PROVIDER_ID, RESPONSES_DRIVER, workspaceURL } from "./config.ts";
import { compactionCandidate, familyAllowed, registry, supportedRecord, virtualModels } from "./registry.ts";
import { telemetry } from "./telemetry.ts";
import { selectTurn } from "./router.ts";
import { contextSize, ineligibility, quote } from "./policy.ts";
import { DECIDE_PATH } from "./http.ts";
import { decisionSummary, TurnInputSchema, type Decision, type Message } from "./types.ts";

const Affinity = z.object({ modelID: z.string(), turnID: z.string(), policy: z.string() });

/** OpenCode owns execution, permissions, history, tools, MCPs and compaction. */
export default Plugin.define({
  id: "databricks.ai-decide",
  async setup(ctx) {
    const config = configure(ctx.options);
    const log = telemetry(resolve(ctx.location.directory, config.logDirectory));
    const controller = new AbortController();
    const registrations: { dispose(): Promise<void> }[] = [];
    const auth = await createAuthClient({ profile: config.profile, host: config.host, accessToken: config.accessToken });
    const token = await auth.token({ login: false });
    log.protect([token.accessToken]);
    const baseURL = workspaceURL(config.responsesBaseURL ?? "/ai-gateway/mlflow/v1", auth.host);
    const decideURL = workspaceURL(config.decideURL ?? DECIDE_PATH, auth.host);
    const catalog = await createModelCatalogClient(undefined, {
      modelServingClient: async () => {
        const headers = await auth.headers({ login: false });
        log.protect(Object.values(headers));
        return { host: auth.host, headers };
      }, workspaceCache: { persistent: false },
    });
    try {
      const records = await catalog.list({ limit: null });
      if ((await catalog.workspaceStatus()).status !== "current") throw new Error("Databricks catalog workspace availability is not current.");
      const accessibleRecords = (await Promise.all(records.filter(supportedRecord).map(async record =>
        await catalog.isAccessible(record.id) ? record : undefined))).filter(record => record !== undefined);
      let actual: ReturnType<typeof registry> = [];
      registrations.push(await ctx.provider.transform(editor => {
        const source = editor.get(PROVIDER_ID);
        if (!source) throw new Error("Native Databricks provider template required (tested with OpenCode 2.4.5).");
        actual = registry(accessibleRecords, [...source.models.values()], baseURL);
        editor.update(PROVIDER_ID, provider => {
          provider.activation = "enabled";
          provider.package = RESPONSES_DRIVER;
          provider.compatibility = { supportsPromptCacheKey: false };
          // Authentication belongs to model.request, not discoverable settings.
          provider.settings = { ...(provider.settings?.cache ? { cache: provider.settings.cache } : {}),
            // 2.4.5 omits this driver from its keyless-provider allowlist;
            // apiKey:false also failed native model discovery. No real token is
            // put into discoverable settings. HTTP headers own authentication.
            apiKey: AUTH_HOOK_MARKER, baseURL, compaction: { type: "summary" }, transport: "http" };
          provider.body = undefined;
          provider.headers = undefined;
        });
        editor.models.set(PROVIDER_ID, [...actual, ...virtualModels(actual)]);
      }));
      registrations.push(await ctx.model.transform(editor => {
        // A model's package and URL override provider settings.
        for (const model of editor.list(PROVIDER_ID)) editor.update(PROVIDER_ID, model.id, item => {
          item.package = RESPONSES_DRIVER;
          item.compatibility = { supportsPromptCacheKey: false };
          item.settings = { ...item.settings, baseURL, compaction: { type: "summary" } };
        });
      }));
      const pending = new Map<string, Promise<{ id: string; decision?: Decision; current?: string }>>();
      const stateKey = (sessionID: string) => `affinity/${sessionID}`;
      registrations.push(await ctx.session.hook("experimental.model.resolve", async event => {
        const policy = policyFor(event.model.id);
        if (event.model.providerID !== PROVIDER_ID || !policy) return;
        if ((await catalog.workspaceStatus()).status !== "current") {
          throw new Error("Databricks catalog workspace availability is not current.");
        }
        const native = await ctx.session.context({ sessionID: event.sessionID });
        const user = native.findLast(message => message.type === "user");
        const turnID = user?.id ?? "auxiliary";
        const prompt = user?.type === "user" ? user.text : "Continue the current agent task.";
        const messages = routingMessages(native, prompt);
        const size = contextSize(messages);
        const outputReserves = new Map(actual.map(model => [String(model.id), model.limit.output]));
        const base = records.filter(model => actual.some(item => item.id === model.id) &&
          familyAllowed(model, policy, config));
        const baseAvailable = new Set((await Promise.all(base.map(async model =>
          await catalog.isAccessible(model.id) ? model.id : undefined))).filter((id): id is string => id !== undefined));
        const eligible = base.filter(model => baseAvailable.has(model.id) &&
          ineligibility(model, size.upperBoundTokens, outputReserves.get(model.id)!, true).length === 0);
        const available = new Set(eligible.map(model => model.id));
        const previous = Affinity.safeParse(await ctx.storage.get(stateKey(event.sessionID)));
        const basePrior = previous.success && previous.data.policy === policy &&
          baseAvailable.has(previous.data.modelID) ? previous.data : undefined;
        const prior = previous.success && previous.data.policy === policy && available.has(previous.data.modelID)
          ? previous.data : undefined;
        if (!available.size && (event.kind === "primary" || event.kind === "compaction")) {
          // Visible-text estimates are not the serialized native request. Let
          // native token accounting and summary compaction arbitrate the handoff.
          const target = compactionCandidate(actual.filter(model => baseAvailable.has(model.id)));
          if (!target) throw new Error("No accessible compatible Databricks model.");
          event.model = { ...event.model, id: target.id, variant: undefined };
          log.write("routing.compaction-preflight", { sessionID: event.sessionID, operation: event.kind,
            resolvedModel: target.id, previousModel: basePrior?.modelID, context: size,
            accounting: "Native OpenCode request preflight, output fitting and summary compaction remain authoritative." });
          return; // Do not persist a compaction handoff as an AI Decide decision.
        }
        if (event.kind !== "primary") {
          // Native agents.compaction.model is the single source of truth for a
          // dedicated real summarizer. Do not silently choose a cheap virtual one.
          if (event.kind === "compaction") {
            throw new Error("Set agents.compaction.model to an accessible real model, not a routing policy.");
          }
          // No ai_decide for titles or transient generation/warming.
          const cheap = eligible.filter(model => available.has(model.id)).toSorted((a, b) =>
            (quote(a, size.estimatedTokens, 1024).shortUsd ?? Infinity) - (quote(b, size.estimatedTokens, 1024).shortUsd ?? Infinity))[0];
          const id = event.kind === "title" ? config.auxiliaryModel ?? cheap?.id : prior?.modelID ?? cheap?.id;
          if (!id || !available.has(id)) throw new Error("No eligible registered Databricks auxiliary model.");
          event.model = { ...event.model, id: Model.ID.make(id), variant: undefined };
          log.write("model.auxiliary", { sessionID: event.sessionID, operation: event.kind, resolvedModel: id });
          return;
        }
        if (!available.size) throw new Error("No compatible Databricks model fits the context and output reserve.");
        const key = `${event.sessionID}/${policy}/${config.mode === "session" ? "session" : turnID}`;
        let task = pending.get(key);
        if (!task) {
          task = (async () => {
            const reuse = prior && (config.mode === "session" || (config.mode !== "step" && prior.turnID === turnID));
            if (reuse) return { id: prior.modelID };
            const assistant = native.findLast(message => message.type === "assistant");
            const current = prior?.modelID ?? (assistant?.type === "assistant" ? assistant.model.id : undefined);
            const result = await selectTurn(TurnInputSchema.parse({ requestId: turnID,
              agentExecution: true, executionRuntime: "opencode", messages,
              objective: policy === "economy" ? "saver" : policy === "deep" ? "quality" : policy === "fast" ? "fast" : "balanced",
              currentModel: current ?? null,
            }), { auth, catalog, nativeModelIds: available, outputReserves, decideURL,
              timeoutMs: config.routingTimeoutMs }, async item => {
              if (config.traceContent) log.write("routing.trace", { sessionID: event.sessionID, event: item });
            }, controller.signal);
            return { id: result.decision.model.id, decision: result.decision, current };
          })();
          pending.set(key, task);
        }
        try {
          const { id, decision, current } = await task;
          controller.signal.throwIfAborted();
          if (!available.has(id) || (await catalog.workspaceStatus()).status !== "current" ||
              !await catalog.isAccessible(id)) throw new Error("Resolved model no longer eligible; refusing inference.");
          event.model = { ...event.model, id: Model.ID.make(id), variant: undefined };
          if (decision) {
            await ctx.storage.set(stateKey(event.sessionID), { modelID: id, turnID, policy });
            log.write("routing.decision", { sessionID: event.sessionID, agent: event.agent, operation: event.kind,
              requestedModel: policy, resolvedModel: id, previousModel: current,
              modelSwitched: !!current && current !== id,
              confidence: decision.confidence, reason: decision.explanation,
              routingLatencyMs: decision.latencyMs, preparationLatencyMs: decision.prepareMs,
              catalogUpdatedAt: decision.catalogUpdatedAt, eligibleCount: decision.eligibleCount,
              summary: decisionSummary(decision), context: decision.context });
          }
        } finally { if (pending.get(key) === task) pending.delete(key); }
      }, { providerID: PROVIDER_ID }));
      registrations.push(await ctx.session.hook("model.request", async event => {
        if (policyFor(event.model.id)) throw new Error("Unresolved virtual Databricks model; refusing inference.");
        if (!actual.some(model => model.id === event.model.id) ||
            (await catalog.workspaceStatus()).status !== "current" ||
            !await catalog.isAccessible(event.model.id)) throw new Error("Databricks inference model is no longer accessible.");
        const fresh = await auth.headers({ login: false });
        log.protect(Object.values(fresh));
        event.baseURL = baseURL;
        for (const key of Object.keys(event.headers)) if (key.toLowerCase() === "authorization") delete event.headers[key];
        Object.assign(event.headers, fresh);
      }, { providerID: PROVIDER_ID }));
      registrations.push(await ctx.session.hook("http.request", async event => {
        const outboundModel = actual.find(model => model.id === event.model.id)?.modelID;
        if (!outboundModel) throw new Error("Unregistered Databricks inference model.");
        const body = await responsesBody(event.request, baseURL, outboundModel);
        // Final transport boundary wins over the driver's bootstrap credential.
        const headers = await auth.headers({ login: false });
        log.protect(Object.values(headers));
        for (const [key, value] of Object.entries(headers)) event.request.headers.set(key, value);
        log.write("inference.request", { sessionID: event.sessionID, agent: event.agent, operation: event.kind,
          model: event.model, outboundModel: body.model, endpoint: new URL(event.request.url).pathname,
          prefixHash: createHash("sha256").update(JSON.stringify({ instructions: body.instructions, tools: body.tools })).digest("hex"),
          inputItems: Array.isArray(body.input) ? body.input.length : undefined,
          ...(config.traceContent ? { body } : {}) });
      }, { providerID: PROVIDER_ID }));
      registrations.push(await ctx.session.hook("http.response", event => {
        log.write("inference.response", { sessionID: event.sessionID, model: event.model, operation: event.kind,
          statusCode: event.response.status });
      }, { providerID: PROVIDER_ID }));
      const events = (async () => {
        const started = new Map<string, { time: number; modelID: string }>();
        for await (const event of ctx.event.subscribe({ signal: controller.signal })) {
          if (config.traceContent) log.write("native.event", event);
          if (event.type === "session.step.started") {
            started.set(event.data.assistantMessageID, { time: event.data.started, modelID: event.data.model.id });
            log.write("inference.started", event.data);
          } else if (event.type === "session.step.first-token" || event.type === "session.step.streamed") {
            const start = started.get(event.data.assistantMessageID);
            log.write(event.type === "session.step.first-token" ? "inference.first-token" : "inference.streamed", {
              ...event.data, latencyMs: start === undefined ? null : event.created - start.time,
            });
          } else if (event.type === "session.step.ended" || event.type === "session.step.failed") {
            const start = started.get(event.data.assistantMessageID);
            const { native: _native, ...data } = event.data;
            const record = records.find(model => model.id === start?.modelID);
            const tokens = "tokens" in data ? data.tokens : undefined;
            const catalogQuote = record && tokens ? quote(record,
              tokens.input + tokens.cache.read + tokens.cache.write, tokens.output + tokens.reasoning,
              tokens.cache.read, tokens.cache.write) : undefined;
            // Native token counters may normalize unavailable provider details to
            // zero. Raw protocol probes retain null/absence for that distinction.
            log.write("inference.ended", { ...data, accountingSource: "OpenCode normalized counters",
              resolvedModel: start?.modelID, catalogQuote,
              costNote: "Native cost can be zero when native catalog rates are missing; quotes are catalog scenarios, not billed charges.",
              totalLatencyMs: start === undefined ? null : event.created - start.time });
            started.delete(event.data.assistantMessageID);
          } else if (event.type === "session.compaction.ended") {
            const { text: _summary, native: _native, ...data } = event.data;
            log.write("compaction.ended", data);
          } else if (event.type === "session.compaction.started" || event.type === "session.compaction.failed") {
            log.write(event.type, event.data);
          } else if (event.type === "session.usage.updated") {
            log.write("usage.updated", { ...event.data, accountingSource: "OpenCode normalized aggregate counters" });
          } else if (!config.traceContent && event.type === "session.created") {
            const { metadata: _metadata, permissions: _permissions, title: _title, ...data } = event.data;
            log.write("session.created", data);
          }
        }
      })().catch(error => { if (!controller.signal.aborted) log.write("events.error", { message: String(error) }); });
      log.write("plugin.ready", { directory: ctx.location.directory, provider: PROVIDER_ID,
        driver: RESPONSES_DRIVER, modelCount: actual.length, mode: config.mode, traceContent: config.traceContent });
      return async () => {
        controller.abort();
        await Promise.allSettled(registrations.map(registration => registration.dispose()));
        await events;
        await catalog.close();
      };
    } catch (error) {
      controller.abort();
      await Promise.allSettled(registrations.map(registration => registration.dispose()));
      await catalog.close();
      throw error;
    }
  },
});

/** Router projection only; native persisted history is never modified. */
export function routingMessages(context: Awaited<ReturnType<Plugin.Context["session"]["context"]>>, prompt: string): Message[] {
  const messages = context.flatMap<Message>(message => {
    if (message.type === "user") return message.text ? [{ role: "user", content: message.text }] : [];
    let content = "";
    if (message.type === "assistant") {
      content = message.content.flatMap(part => {
        if (part.type === "text") return [part.text];
        if (part.type !== "tool") return []; // No opaque/native replay data or reasoning.
        const state = part.state;
        const result = state.status === "completed"
          ? state.content.flatMap(item => item.type === "text" ? [item.text] : [`[${item.mime} file]`]).join("\n")
          : state.status === "error" ? state.error.message : "";
        return [`Tool ${part.name} (${state.status})\n${result}`];
      }).join("\n");
    } else if (message.type === "compaction" && "summary" in message) {
      content = message.summary;
    }
    // Preserve visible/result text for the eligibility heuristic. buildDecision
    // separately bounds router excerpts. Native system, skill, tool input and
    // replay state remain solely in OpenCode, whose request accounting is final.
    return content ? [{ role: "assistant", content }] : [];
  });
  if (messages.at(-1)?.role !== "user" || messages.at(-1)?.content !== prompt) messages.push({ role: "user", content: prompt });
  return messages;
}

/** Fail before transport if another transform misroutes a resolved request. */
export async function responsesBody(request: Request, baseURL: string, modelID: string) {
  const url = new URL(request.url);
  const expected = new URL(`${baseURL}/responses`);
  if (request.method !== "POST" || url.href !== expected.href) {
    throw new Error("Databricks inference must POST to the configured Unified Responses endpoint without query parameters.");
  }
  const body: unknown = await request.clone().json();
  if (!body || typeof body !== "object" || !("model" in body) || body.model !== modelID) {
    throw new Error("Databricks outbound model does not match its resolved registry identity.");
  }
  return body as Record<string, unknown>;
}
````

## Original: `packages/opencode/package.json`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `89b9381d9a2cd42bcfe0595657f872b3e0e622b310374bf6200ecbfaf30d34e1`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````json
{
  "name": "@dbx-lakebrain/opencode",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./index.ts",
    "./server": "./index.ts",
    "./configuration": "./configuration.ts"
  },
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "bun test"
  },
  "dependencies": {
    "@dbx-tools/auth": "0.11.53",
    "@dbx-tools/dbx-model-catalog": "0.3.4",
    "@dbx-tools/shared-core": "0.11.53",
    "@opencode/plugin": "2.4.5",
    "@opencode/schema": "2.4.5",
    "zod": "4.6.7"
  },
  "devDependencies": {
    "@opencode/client": "2.4.5",
    "@types/bun": "1.4.5",
    "typescript": "^5.9.3"
  },
  "description": "Native OpenCode Databricks Responses provider with AI Decide routing",
  "files": [
    "*.ts",
    "!*.test.ts",
    "README.md",
    "examples"
  ]
}
````

## Original: `packages/opencode/plugin.test.ts`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `2b9ed1c595e17d13de0db9000e29a68266df4d71631eafe777a4da7fc5c935c8`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````typescript
import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { configure, POLICIES, RESPONSES_DRIVER, workspaceURL } from "./config.ts";
import { compactionCandidate, familyAllowed, registry, virtualModels } from "./registry.ts";
import { telemetry } from "./telemetry.ts";
import { buildDecision, type Model } from "./policy.ts";
import { TurnInputSchema } from "./types.ts";
import { responsesBody } from "./index.ts";

const record: Model = {
  id: "catalog-gpt-unit", name: "Unit GPT", description: "Description from the catalog.",
  aliases: ["system.ai.gpt-unit"], type: "chat", status: "active", publisher: "OpenAI",
  modalities: { input: ["text"], output: ["text"] },
  capabilities: { tools: true, responses: true, apply_patch: false, web_search: false },
  limits: { input: 90_000, context: 100_000, output: 10_000 },
  price: {}, tasks: [], use_cases: [], availability: {}, average_price: {},
  sources: {}, notices: [], rankings: [], benchmarks: [],
};

test("config reuses owning Databricks environment names and refuses implicit profile selection", () => {
  expect(configure({}, { DATABRICKS_CONFIG_PROFILE: "chosen" }).profile).toBe("chosen");
  expect(configure({ profile: "explicit" }, { DATABRICKS_CONFIG_PROFILE: "environment" }).profile).toBe("explicit");
  expect(configure({ host: "https://workspace.invalid", accessToken: "unit-token" }, {}).mode).toBe("adaptive");
  expect(() => configure({}, {})).toThrow("explicit Databricks profile");
  expect(() => configure({ profile: "chosen", unknown: true }, {})).toThrow();
});

test("API overrides cannot send workspace credentials to another origin", () => {
  expect(workspaceURL("/responses", "https://workspace.invalid")).toBe("https://workspace.invalid/responses");
  for (const url of ["http://workspace.invalid", "https://attacker.invalid/path",
    "https://user:password@workspace.invalid", "https://workspace.invalid/path?token=secret"]) {
    expect(() => workspaceURL(url, "https://workspace.invalid")).toThrow();
  }
});

test("registry uses catalog service aliases, exact limits and a Responses driver for both families", () => {
  const claude = { ...record, id: "claude-unit", publisher: "Anthropic", aliases: ["system.ai.claude-unit"] };
  const models = registry([record, claude], [], "https://workspace.invalid/api");
  expect(models.map(model => String(model.modelID))).toEqual(["system.ai.gpt-unit", "system.ai.claude-unit"]);
  for (const model of models) {
    expect(model.package).toBe(RESPONSES_DRIVER);
    expect(model.limit).toEqual({ input: 90_000, context: 100_000, output: 10_000 });
    expect(model.cost).toEqual([]); // unknown costs are not free
    expect(model.capabilities.freeform).toEqual([]); // JSON function encoding, not provider custom tools
    expect(model.settings?.compaction).toEqual({ type: "summary" });
    expect("cacheFormat" in model.compatibility).toBe(false);
  }
  expect(virtualModels(models).map(model => String(model.id))).toEqual([...POLICIES]);
  expect(virtualModels(models).find(model => model.id === "auto-gpt")?.modelID).toContain("gpt-");
  expect(familyAllowed(claude, "auto-gpt", configure({ profile: "test" }, {}))).toBe(false);
  expect(familyAllowed(record, "auto-claude", configure({ profile: "test" }, {}))).toBe(false);
});

test("registry excludes unknown windows, missing service identities and unverified families", () => {
  expect(registry([{ ...record, limits: null }, { ...record, aliases: [] },
    { ...record, publisher: "Google" }, { ...record, open_weights: true }], [], "https://workspace.invalid/api")).toEqual([]);
});

test("context handoff chooses largest effective input window, not the prior smaller window", () => {
  const models = registry([record, { ...record, id: "larger-context-smaller-input",
    limits: { context: 200_000, input: 50_000, output: 10_000 } }], [], "https://workspace.invalid/api");
  expect(String(compactionCandidate(models)?.id)).toBe(record.id);
  expect(compactionCandidate([])).toBeUndefined();
});

test("HTTP boundary rejects wrong models, methods and endpoint/query rewrites", async () => {
  const baseURL = "https://workspace.invalid/ai-gateway/mlflow/v1";
  const init = { method: "POST", body: JSON.stringify({ model: "system.ai.unit", input: [] }) };
  expect((await responsesBody(new Request(`${baseURL}/responses`, init), baseURL, "system.ai.unit")).model).toBe("system.ai.unit");
  for (const url of [`${baseURL}/responses?token=secret`, `${baseURL}/responses#fragment`,
    `${baseURL}/chat/completions`, "https://other.invalid/ai-gateway/mlflow/v1/responses"]) {
    await expect(responsesBody(new Request(url, init), baseURL, "system.ai.unit")).rejects.toThrow();
  }
  await expect(responsesBody(new Request(`${baseURL}/responses`), baseURL, "system.ai.unit")).rejects.toThrow("POST");
  await expect(responsesBody(new Request(`${baseURL}/responses`, init), baseURL, "system.ai.other")).rejects.toThrow("registry");
});

test("GA ai_decide v2 typed state respects the combined UTF-8 byte budget", () => {
  const input = TurnInputSchema.parse({ requestId: "multilingual",
    messages: [{ role: "user", content: "你好😀".repeat(20_000) }] });
  const prepared = buildDecision(input, [record], "catalog-date");
  expect(prepared.body.options.version).toBe("2.0");
  expect(prepared.body.state[0]?.type).toBe("json");
  expect(new TextEncoder().encode(JSON.stringify({
    state: prepared.body.state, questions: prepared.body.questions,
  })).length).toBeLessThanOrEqual(32 * 1024);
  expect(prepared.context.routerTruncated).toBe(true);
});

test("metadata telemetry is private and redacts known secrets even in optional trace text", () => {
  const directory = mkdtempSync(join(tmpdir(), "opencode-routing-log-"));
  const log = telemetry(directory);
  log.protect(["secret-credential-for-unit-test"]);
  log.write("test", { headers: { Authorization: "Bearer unknown-token" },
    body: "secret-credential-for-unit-test", value: "Bearer unknown-token" });
  const output = readFileSync(log.file, "utf8");
  expect(output).not.toContain("secret-credential-for-unit-test");
  expect(output).not.toContain("unknown-token");
  expect(statSync(log.file).mode & 0o777).toBe(0o600);
});

test("public OpenCode entry bundles without any Paseo or parent-experiment dependency", async () => {
  const result = await Bun.build({ entrypoints: [join(import.meta.dir, "index.ts")], target: "bun", packages: "external" });
  expect(result.success).toBe(true);
  const source = await result.outputs[0]!.text();
  expect(source).not.toContain("@getpaseo");
  expect(source).not.toContain("installation.json");
  expect(source).not.toContain("BRIDGE_URL");
});
````

