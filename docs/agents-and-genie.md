# Build agents and Genie experiences

Choose native AppKit Agents, Mastra, or direct Genie based on who owns the
conversation and which runtime features the application needs.

## Choose the conversation owner

| Path                                   | Conversation and history owner                | Use when                                                                                        | Identity                                      |
| -------------------------------------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------- | --------------------------------------------- |
| Native AppKit Agents                   | The AppKit Agents runtime                     | The app needs AppKit-native agents, tools, streams, threads, cancellation, or approvals         | AppKit request context                        |
| Mastra with `@dbx-tools/appkit-mastra` | Mastra storage, with Lakebase when registered | One agent turn must combine AppKit tools, workflows, MCP, memory, approvals, or model selection | Configurable user or service-principal policy |
| Direct Genie chat                      | The configured Genie space                    | One Genie space can answer the request without a supervisor agent                               | Signed-in user's on-behalf-of-user identity   |

Use the beta native AppKit Agents plugin when the application needs
AppKit-native agent definitions, tools, streaming, threads, cancellation, and
approvals. Follow the
[AppKit Agents documentation](https://developers.databricks.com/docs/appkit/v0)
for that workflow.

Use [@dbx-tools/appkit-mastra](../packages/js/node/appkit-mastra/README.md)
when the application already uses Mastra or needs Mastra memory, workflows,
MCP, processors, workspaces, or its tool ecosystem.

Use direct Genie chat when one Genie space owns the conversation. Direct Genie
keeps messages and threads in Genie. It does not write Mastra memory.

## Understand the request path

For a Mastra-backed turn, the browser reads the plugin's published client
configuration and sends the message to the AppKit route. AppKit authenticates
the request and supplies trusted request context. The Mastra adapter selects the
agent, model, thread, and tools, then streams the response back to the UI. When
Lakebase is registered, Mastra persists the thread and memory under the caller's
resource scope.

Direct Genie follows the same browser-to-AppKit boundary, but the route sends
the turn to the configured Genie space using the caller's on-behalf-of-user
identity. Genie owns the conversation ID and history. AppKit toolkits used by a
Mastra agent keep their native identity and security behavior. Workspace
credentials do not move into Mastra or the browser.

## Register a Mastra agent

Install the agent packages:

```bash
bun add @databricks/appkit @dbx-tools/appkit @dbx-tools/appkit-mastra
```

Register an agent:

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

Registering `lakebase()` enables Mastra thread storage and vector memory unless
you disable them. The default command sandbox is Monty. Use the Lakebox adapter
when commands need a persistent Linux home or long-running services.

## Render Mastra chat

Install the UI package and render the matching agent:

```bash
bun add @dbx-tools/ui-mastra
```

```tsx
import { MastraChat } from "@dbx-tools/ui-mastra/react";

export function ChatPage() {
  return <MastraChat agentId="analyst" threadPlacement="auto" showModelPicker />;
}
```

Import `@dbx-tools/ui-mastra/styles.css` after the AppKit UI theme.

The UI supports streaming, thread management, approvals, feedback, exports,
model selection, chart and data embeds, and application request context.

For an assistant that remains available across application routes, mount
`MastraAssistant` above the route outlet:

```tsx
import { MastraAssistant } from "@dbx-tools/ui-mastra/react";

export function App() {
  return (
    <MastraAssistant
      side="right"
      resizable={{ defaultSize: 480, minSize: 360, storageKey: "assistant-size" }}
      launcher={{ position: "bottom-right", label: "Open assistant" }}
      chat={{ agentId: "analyst", threadPlacement: "top", showModelPicker: true }}
    >
      <AuthenticatedApplication />
    </MastraAssistant>
  );
}
```

Dock mode is the desktop default. It narrows the application pane and provides
a resizable separator instead of covering application content. On narrow
screens, the assistant uses a modal surface with focus containment and an
explicit close control.

## Render direct Genie chat

Select a configured Genie alias instead of an agent:

```tsx
import { MastraChat } from "@dbx-tools/ui-mastra/react";

export function GeniePage() {
  return <MastraChat genieSpace="sales" threadPlacement="auto" />;
}
```

The server's direct Genie routes use the signed-in user's on-behalf-of-user
identity. The caller must have access to the configured Genie space.

## Add tools and approvals

AppKit tool-provider plugins flow into Mastra through the
`tools(plugins)` callback. Await each toolkit because providers can perform
asynchronous discovery.

Tools marked as destructive require approval through the adapter. Set Mastra's
`requireApproval` on a tool when a regular write also requires human approval.
Lakebase-backed storage is required to persist and resume a suspended run.

## Choose the next capability

- Add [per-user Lakebox workloads](lakebox.md) when commands need a persistent
  Linux home, installed software, or long-running services.
- Add [memory, search, and approved actions](memory-search-and-actions.md) when
  the agent needs durable recall, governed discovery, or approval-gated
  communication.
- Add the [model gateway](model-gateway.md) when OpenAI-compatible, Anthropic,
  embedding, or Codex clients must use Databricks-hosted models.
- Use the full
  [AppKit-Mastra guide](appkit-mastra.md) for workflows, MCP exposure, remote
  skills, workspace sandboxes, observability, and route-level configuration.

## <a id="additional-resources"></a> Additional resources

- [@dbx-tools/appkit-mastra](../packages/js/node/appkit-mastra/README.md)
- [@dbx-tools/genie](../packages/js/node/genie/README.md)
- [@dbx-tools/ui-mastra](../packages/js/ui/mastra/README.md)
- [@dbx-tools/shared-mastra](../packages/js/shared/mastra/README.md)
- [@dbx-tools/shared-genie](../packages/js/shared/genie/README.md)
