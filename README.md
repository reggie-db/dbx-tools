<!-- docs-site:ignore:start -->

**[Documentation](https://docs.dbx.tools/)**: guides, package reference, and API
reference.

<!-- docs-site:ignore:end -->

# dbx-tools

Build Databricks Apps that combine AppKit services with agents, AI/BI Genie,
per-user compute, governed data access, and local developer tools.

`dbx-tools` is a set of TypeScript, React, CLI, and Python packages for the
integration work around a Databricks application. It connects AppKit to Mastra,
hosts direct Genie chat, routes model clients to Databricks, adds durable memory
and approval-gated actions, provides per-user Lakebox workloads, and keeps the
browser and server on shared typed contracts.

Use Databricks AppKit as the application foundation. Add only the dbx-tools
packages needed for capabilities that span native plugins, local tools, or
third-party runtimes.

## How AppKit, dbx-tools, and Mastra fit together

| Layer                                                                 | Responsibility                                                                                                                              |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| [Databricks AppKit](https://developers.databricks.com/docs/appkit/v0) | Application lifecycle, authentication and execution context, native Databricks plugins, server routes, testing, and React foundations.      |
| dbx-tools                                                             | Databricks-specific integration and policy across AppKit plugins, Mastra, Genie, Lakebox, model protocols, local services, and reusable UI. |
| [Mastra](https://mastra.ai/docs)                                      | Optional agent and workflow runtime for tools, memory, storage, MCP, processors, human approval, and durable execution.                     |

An application can use AppKit without dbx-tools, and it can use dbx-tools
without Mastra. The Mastra packages are one capability tier in the larger
workspace.

## Use native AppKit first

AppKit provides Analytics, Genie, Files, Lakebase, Model Serving, Jobs, UI
components, testing, and evaluation contracts. It also provides beta AI Search
and beta Agents plugins. Use those surfaces directly when they meet the
application requirement.

Use dbx-tools when an application needs integration or runtime policy outside
one native plugin, including:

- Mastra agents and workflows hosted inside an AppKit application.
- Direct Genie chat and Mastra chat in one shared UI and route surface.
- Per-user Lakebox accounts, persistent homes, services, and agent sandboxes.
- Databricks-first memory with a lazy Graphiti fallback.
- Model discovery and OpenAI, Anthropic, embedding, and Codex protocol
  gateways.
- Approval-gated communication, federated search, and web tools.
- Shared configuration, authentication, local services, and browser-safe
  contracts used across these capabilities.

This repository tests `@databricks/appkit` and `@databricks/appkit-ui` as an
exact pair pinned in the root package catalog.

## What dbx-tools adds

- **AppKit application defaults:** Resolve supported Databricks, bundle,
  `app.yaml`, and Lakebase configuration before AppKit plugins initialize.
- **Mastra inside AppKit:** Register agents and workflows with AppKit identity,
  Databricks toolkits, model selection, Lakebase-backed storage, MCP, tracing,
  and streaming routes.
- **Direct Genie experiences:** Stream Genie Agent Mode events into the same
  typed message and UI system used by Mastra while Genie remains the
  conversation owner.
- **Per-user Lakebox workloads:** Map each authenticated application user to an
  isolated account with a persistent home, terminal, desktop, services,
  metrics, and a Mastra workspace sandbox.
- **Model routing and protocol gateways:** Discover workspace models by
  capability or loose name and expose them through OpenAI Responses, Chat
  Completions, Anthropic Messages, embeddings, and Codex-compatible routes.
- **Memory, search, and approved actions:** Combine Databricks Agent Memory,
  Graphiti, AI Search, Lakebase full-text search, web search, and human-approved
  communication tools.
- **Reusable product UI:** Add AppKit-oriented branding, authentication,
  search, email, Mastra chat, direct Genie chat, Lakebox controls, threads,
  approvals, charts, tables, exports, and feedback.
- **Local Databricks services:** Use one CLI for authentication, model gateways,
  Genie Code, Lakebase proxying, Graphiti, AppKit environment export, and gated
  tunnels.
- **Shared configuration, locking, and messaging:** Resolve settings from
  project and Databricks sources, serialize critical sections across processes
  or replicas, and publish typed Postgres topic events between app instances.
- **Portable data and runtime contracts:** Share Zod schemas, filesystems,
  configuration, logging, networking, and generated PythonMonkey bindings
  across browser, Node, Bun, and Python environments.

## Build an AppKit agent

Install the AppKit and agent packages:

```bash
bun add @databricks/appkit @dbx-tools/appkit @dbx-tools/appkit-mastra
```

Register an agent with native AppKit plugins:

```ts
import { genie, lakebase, server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";
import { agents, mastra } from "@dbx-tools/appkit-mastra";

const analyst = agents.createAgent({
  instructions: "Answer questions about workspace data.",
  async tools(plugins) {
    return {
      ...((await plugins.genie?.toolkit()) ?? {}),
    };
  },
});

await appkit.createApp({
  plugins: [
    server(),
    genie(),
    lakebase(),
    mastra({
      agents: { analyst },
      defaultAgent: "analyst",
      genieSpaces: {
        sales: process.env.DATABRICKS_GENIE_SPACE_ID!,
      },
    }),
  ],
});
```

`lakebase()` enables durable Mastra threads and vector memory unless the Mastra
configuration disables them. AppKit tool-provider plugins flow into the agent
through the asynchronous `tools(plugins)` callback.

Add the matching React chat surface:

```tsx
import "@databricks/appkit-ui/styles.css";
import "@dbx-tools/ui-mastra/styles.css";
import { MastraChat } from "@dbx-tools/ui-mastra/react";

export function ChatPage() {
  return <MastraChat agentId="analyst" threadPlacement="auto" showModelPicker enableExport />;
}
```

The same component can connect directly to a configured Genie space:

```tsx
<MastraChat genieSpace="sales" threadPlacement="auto" enableExport />
```

Direct mode keeps conversations and messages in Genie. Agent mode uses the
configured Mastra memory and storage policy. See
[Build agents and Genie experiences](docs/agents-and-genie.md) for the runtime
selection guide.

## Choose what to build

- [Build an AppKit application](docs/get-started-appkit.md) with Databricks
  authentication, server plugins, shared configuration, and React UI.
- [Build an agent or Genie experience](docs/agents-and-genie.md) with native
  AppKit Agents, Mastra, direct Genie chat, durable threads, and data embeds.
- [Host Mastra agents with AppKit](docs/appkit-mastra.md) using streaming
  routes, AppKit toolkits, workflows, MCP, memory, and model selection.
- [Configure AppKit backends](docs/appkit-backend.md) so configuration and
  Lakebase access resolve before native plugins initialize.
- [Connect model clients to Databricks](docs/model-gateway.md) using OpenAI
  Responses, Chat Completions, Anthropic Messages, embeddings, or Codex.
- [Add memory, search, and approved actions](docs/memory-search-and-actions.md)
  to an AppKit or Mastra application.
- [Work with Databricks files and ingestion](docs/data-and-files.md) using
  AppKit Files, portable filesystems, or Zerobus.
- [Add approval-gated email](docs/email.md) with sender policy, SMTP or outbox
  delivery, and a Mastra approval step.
- [Give each app user a Lakebox](docs/lakebox.md) with a terminal, desktop,
  persistent home, OCI services, and a Mastra workspace sandbox.
- [Use the dbx CLI and local services](docs/cli-and-local-services.md) for
  authentication, native OpenCode, Lakebase proxying, Genie Code, model
  gateways, and tunnels.
- [Use shared cross-runtime utilities](docs/shared-core.md) for parsing,
  schemas, async control, hashing, networking, and logging that run in a
  browser, Node, or Bun.

## Common workflows

### Configure AppKit before plugin startup

Use [@dbx-tools/appkit](packages/js/node/appkit) when an AppKit backend needs
configuration before native plugins initialize. The wrapper delegates
application construction to AppKit after it resolves supported configuration
sources.

```ts
import { lakebase, server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";

await appkit.createApp({
  plugins: [server(), lakebase()],
});
```

### Add an application-wide assistant

Mount `MastraAssistant` above the route outlet when chat state must survive
navigation. Its dock mode reflows the application and provides a resizable
split. Overlay mode is available when covering application content is
intentional.

```tsx
import { MastraAssistant } from "@dbx-tools/ui-mastra/react";

export function App() {
  return (
    <MastraAssistant
      mode="dock"
      side="right"
      resizable={{ defaultSize: 480, minSize: 360 }}
      chat={{ showModelPicker: true, threadPlacement: "top" }}
    >
      <AuthenticatedApplication />
    </MastraAssistant>
  );
}
```

### Give each user a persistent Lakebox

Use [@dbx-tools/appkit-lakebox](packages/js/node/appkit-lakebox) to share one
application-managed Lakebox across authenticated users while isolating their
accounts, homes, routes, ports, and services. The same runtime can back the
Lakebox React controls and Mastra workspace sandbox. See
[Run per-user Lakebox workloads](docs/lakebox.md) for the complete setup.

### Select a workspace model by intent

Use [@dbx-tools/model](packages/js/node/model) when backend code needs one model
without hard-coding a serving endpoint. The client discovers available models,
normalizes the catalogue, applies the requested protocol and capability policy,
and returns the authenticated Databricks route.

```ts
import { createModelClient } from "@dbx-tools/model";

const models = await createModelClient({
  auth: { profile: "MY-PROFILE" },
});

const selected = await models.resolveModel({ explicit: "claude sonnet" });
const route = await models.route({
  explicit: selected.modelId,
  protocol: "responses",
});
```

### Connect OpenAI and Anthropic clients

Run the local model gateway when a coding tool or another client expects a
standard model protocol:

```bash
dbx model-gateway --profile MY-PROFILE --listen tcp://127.0.0.1:4000
```

Point the client at `http://127.0.0.1:4000/v1` and use the output of
`dbx model-gateway token` as its API key. Register
[@dbx-tools/appkit-model-gateway](packages/js/node/appkit-model-gateway) instead
when the protocol routes belong inside a Databricks App.

### Run native OpenCode with Databricks routing

The CLI installs or updates the supported OpenCode CLI globally, then upserts
the independent Databricks model-provider and AI Decide plugins in the global
OpenCode configuration.

```bash
dbx opencode --profile MY-PROFILE
dbx opencode --profile MY-PROFILE -- run --model databricks/auto "Review this repository."
```

The model-provider plugin exposes compatible real workspace models. The
separate AI Decide plugin adds Auto plus one selector for each eligible
catalog-owned objective tier. Selector IDs, names, guidance, and membership
follow the live model catalog. OpenCode retains its native tools, MCPs,
permissions, history, subagents, and compaction.
See [@dbx-tools/opencode](packages/js/node/opencode),
[@dbx-tools/opencode-model-provider](packages/js/node/opencode-model-provider),
and [@dbx-tools/opencode-ai-decide](packages/js/node/opencode-ai-decide).

### Resolve Databricks authentication for local tools

The CLI resolves project configuration automatically. Pass a profile explicitly
when a command must target a specific workspace:

```bash
dbx auth --profile MY-PROFILE login
dbx auth --profile MY-PROFILE status
```

[@dbx-tools/auth](packages/js/node/auth) provides the same credential lifecycle
for Node and Bun code, including user OAuth, personal access tokens, machine
credentials, App service principal identity, and App on-behalf-of-user identity.

### Require human approval before email delivery

Use [@dbx-tools/email](packages/js/node/email) to give a Mastra agent a
`send_email` tool that suspends before delivery. The chat UI renders a formatted
approval request and resumes the tool after the user approves or denies it.

```ts
import { emailTool } from "@dbx-tools/email";
import { agents } from "@dbx-tools/appkit-mastra";

const support = agents.createAgent({
  instructions: "Draft the reply and request approval before sending it.",
  tools: () => ({ send_email: emailTool() }),
});
```

See [Add approval-gated email](docs/email.md) for AppKit plugin registration,
sender policy, SMTP, outbox mode, and AppKit-native tool support.

### Put an access gate in front of a local command

Use the tunnel command when a local process needs a public URL restricted to
approved email domains or addresses:

```bash
dbx tunnel --allow example.com -- bun src/server.ts
dbx tunnel status --allow example.com
```

The command runs the target process on a private local port, fronts it with a
tunnel, and applies the passwordless access gate before forwarding traffic.

### Load shared brand context

Use one YAML or JSON source for product names, assets, color, typography, and
assistant writing guidance:

```ts
import { brandFiles } from "@dbx-tools/core";

const context = await brandFiles.loadBrandContext();
```

Browser code can consume the same validated shape through
`@dbx-tools/shared-core` and `@dbx-tools/ui/branding`.

## Package map

| Use case                                  | Packages                                                                                                                                                                                                                                                     |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| AppKit configuration and runtime helpers  | [@dbx-tools/appkit](packages/js/node/appkit)                                                                                                                                                                                                                 |
| AppKit-hosted Mastra agents and workflows | [@dbx-tools/appkit-mastra](packages/js/node/appkit-mastra), [@dbx-tools/shared-mastra](packages/js/shared/mastra), [@dbx-tools/ui-mastra](packages/js/ui/mastra)                                                                                             |
| Genie streaming and browser contracts     | [@dbx-tools/genie](packages/js/node/genie), [@dbx-tools/shared-genie](packages/js/shared/genie)                                                                                                                                                              |
| Per-user Lakebox workloads                | [@dbx-tools/lakebox](packages/js/node/lakebox), [@dbx-tools/appkit-lakebox](packages/js/node/appkit-lakebox), [@dbx-tools/shared-lakebox](packages/js/shared/lakebox), [@dbx-tools/ui-lakebox](packages/js/ui/lakebox)                                       |
| Workspace model discovery and policy      | [@dbx-tools/model](packages/js/node/model), [@dbx-tools/model-protocol](packages/js/node/model-protocol), [@dbx-tools/shared-model](packages/js/shared/model)                                                                                                |
| Model protocol gateway                    | [@dbx-tools/appkit-model-gateway](packages/js/node/appkit-model-gateway), [@dbx-tools/shared-model-gateway](packages/js/shared/model-gateway), [@dbx-tools/cli](packages/js/cli/dbx-tools)                                                                   |
| Native OpenCode with AI Decide routing    | [@dbx-tools/opencode](packages/js/node/opencode), [@dbx-tools/opencode-model-provider](packages/js/node/opencode-model-provider), [@dbx-tools/opencode-ai-decide](packages/js/node/opencode-ai-decide), [@dbx-tools/cli](packages/js/cli/dbx-tools)          |
| Managed Genie Code                        | [@dbx-tools/genie-code](packages/js/node/genie-code), [@dbx-tools/cli](packages/js/cli/dbx-tools)                                                                                                                                                            |
| Databricks authentication                 | [@dbx-tools/auth](packages/js/node/auth), [@dbx-tools/shared-auth](packages/js/shared/auth), [@dbx-tools/cli](packages/js/cli/dbx-tools)                                                                                                                     |
| Durable memory and Graphiti               | [@dbx-tools/appkit-memory](packages/js/node/appkit-memory), [dbx-tools-graphiti](packages/py/graphiti)                                                                                                                                                       |
| AI Search and Lakebase full-text search   | [@dbx-tools/search](packages/js/node/search), [@dbx-tools/shared-search](packages/js/shared/search), [@dbx-tools/ui](packages/js/ui/appkit)                                                                                                                  |
| Approval-gated email                      | [@dbx-tools/email](packages/js/node/email), [@dbx-tools/shared-email](packages/js/shared/email), [@dbx-tools/shared-email-template](packages/js/shared/email-template), [@dbx-tools/ui](packages/js/ui/appkit)                                               |
| Web search and page fetch                 | [@dbx-tools/appkit-web-search](packages/js/node/appkit-web-search)                                                                                                                                                                                           |
| Databricks files and Zerobus ingest       | [@dbx-tools/databricks](packages/js/node/databricks), [@dbx-tools/databricks-zerobus](packages/js/node/databricks-zerobus), [@dbx-tools/fs](packages/js/node/fs), [@dbx-tools/shared-fs](packages/js/shared/fs)                                              |
| Local services and gated tunnels          | [@dbx-tools/cli](packages/js/cli/dbx-tools), [@dbx-tools/cli-service](packages/js/cli/service), [@dbx-tools/tunnel](packages/js/node/tunnel), [@dbx-tools/appkit-tunnel](packages/js/node/appkit-tunnel), [@dbx-tools/auth-gate](packages/js/node/auth-gate) |
| Postgres locks and topic messaging        | [@dbx-tools/postgres](packages/js/node/postgres)                                                                                                                                                                                                             |
| React foundations and branding            | [@dbx-tools/ui](packages/js/ui/appkit), [@dbx-tools/ui-mastra](packages/js/ui/mastra), [@dbx-tools/ui-lakebox](packages/js/ui/lakebox)                                                                                                                       |
| Shared configuration and contracts        | [@dbx-tools/shared-core](packages/js/shared/core), [@dbx-tools/core](packages/js/node/core), [@dbx-tools/path](packages/js/node/path), [@dbx-tools/cli-args](packages/js/cli/args)                                                                           |
| Bun-first workspace generation            | [@dbx-tools/projen](projen)                                                                                                                                                                                                                                  |

Package READMEs own import examples, configuration, runtime behavior, and
operational limits. The [generated API reference](https://docs.dbx.tools/api/)
owns exported TypeScript and Python symbols.

## Python packages

Use [dbx-tools-graphiti](packages/py/graphiti) for the Graphiti REST and MCP
runtime with PostGraph storage. Use
[dbx-tools-node-runtime](packages/py/node-runtime) to run generated
PythonMonkey-backed Node packages in notebooks, Lakeflow Jobs, and other
managed Python environments.

Install a published distribution with `uv`:

```bash
uv add dbx-tools-graphiti
```

## Requirements and boundaries

- Use Bun for JavaScript and TypeScript package management, scripts, and tests.
- The published Python packages require Python 3.11 or later and earlier than
  Python 4.
- Workspace operations require an explicit Databricks profile or AppKit
  execution context.
- AppKit browser clients use each plugin's published client configuration and
  shared route contracts.
- Some Databricks and AppKit integrations are beta or depend on preview APIs.
  Each package guide identifies those limits.

## <a id="additional-resources"></a> Additional resources

- [Guides](docs)
- [Package reference](packages)
- [CLI reference](packages/js/cli/dbx-tools)
- [Generated API reference](https://docs.dbx.tools/api/)
- [Release notes](docs/releases)
- [Contributor and generator guide](projen)

<!-- docs-site:ignore:start -->

## Develop this repository

Install dependencies and synthesize generated files:

```bash
bun install
bunx projen
```

Run focused package checks before broader workspace validation:

```bash
bun run --filter '<package-name>' compile
bun run --filter '<package-name>' test
bun run docs:check-readmes
bun run docs:link-check
```

Use [the Projen guide](projen/README.md) for workspace development and
[the documentation index](docs/README.md)
for product guides and the local documentation build.

### Track repository work

Install Backlog.md globally, then read the project's workflow and queued work
from the repository root.

```bash
bun add --global backlog.md@1.57.4
backlog instructions overview
backlog task list --status "Ready" --plain
backlog browser
```

[backlog.config.yml](backlog.config.yml) configures task types, statuses,
priorities, and labels. Use tasks for bugs, enhancements, plans, migrations,
research, and audits. Keep acceptance criteria and progress on the task, and
attach specifications and evidence from [backlog/docs](backlog/docs).
Create architecture decisions with `backlog decision create`.

Read the matching `backlog instructions task-creation`, `task-execution`, or
`task-finalization` guide before changing task records. Use the CLI to preserve
record metadata and relationships. [AGENTS.md](AGENTS.md) records the repository's
status and verification conventions.

<!-- docs-site:ignore:end -->
