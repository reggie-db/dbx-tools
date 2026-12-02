# Build an AppKit application with dbx-tools

Build the application on Databricks AppKit, then add dbx-tools packages for
capabilities that AppKit does not own. AppKit remains responsible for the
application lifecycle, authentication, request context, and native plugins.
dbx-tools adds shared configuration, Mastra integration, Lakebox, model
gateways, durable memory, approved actions, and reusable React UI.

## Choose the application path

Start with the smallest path that owns the complete workflow:

| Requirement                                                                   | Start with                            | Add dbx-tools when                                                                  |
| ----------------------------------------------------------------------------- | ------------------------------------- | ----------------------------------------------------------------------------------- |
| A Databricks App with native data, file, model, job, Genie, or agent features | AppKit and its owning plugin          | The app needs shared setup or UI outside the native plugin                          |
| A Mastra agent or workflow in a Databricks App                                | AppKit and `@dbx-tools/appkit-mastra` | Mastra must use AppKit tools, Genie, Lakebase memory, or Databricks model selection |
| One Genie space as the conversation owner                                     | AppKit Genie or direct Genie chat     | The app needs the dbx-tools chat shell, exports, embeds, or shared conversation UI  |
| A reusable runtime capability outside an AppKit request                       | The owning `@dbx-tools/*` package     | An AppKit adapter is required to expose it through the application lifecycle        |

This separation keeps authentication and plugin behavior with AppKit while
letting the same dbx-tools capabilities work in applications, scripts, and
local services.

## Install the AppKit helpers

Add AppKit and the dbx-tools AppKit package to your application:

```bash
bun add @databricks/appkit @dbx-tools/appkit
```

Create the server:

```ts
import { server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";

await appkit.createApp({
  plugins: [server()],
});
```

The dbx-tools wrapper resolves supported Databricks and Lakebase configuration
before AppKit initializes plugins. It then delegates application construction
to AppKit.

## Add one application capability

The following application registers Genie, Lakebase, and a Mastra agent. The
agent receives the native AppKit Genie toolkit, while Lakebase provides durable
Mastra threads and vector memory:

```bash
bun add @dbx-tools/appkit-mastra
```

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

Use the [agents and Genie guide](agents-and-genie.md) to choose between native
AppKit Agents, a Mastra agent, and direct Genie chat before expanding this
example.

## Use the owning plugin

Use the native AppKit plugin when it provides the complete capability:

- Analytics for SQL warehouse queries.
- Genie for Genie conversations.
- Files for Unity Catalog volumes.
- Lakebase for PostgreSQL pools.
- Model Serving for endpoint invocation.
- Jobs, AI Search, and Agents for their AppKit-native workflows.

Add a dbx-tools plugin for behavior outside that native surface:

- [@dbx-tools/appkit-mastra](../packages/js/node/appkit-mastra/README.md)
  hosts Mastra agents.
- [@dbx-tools/appkit-lakebox](../packages/js/node/appkit-lakebox/README.md)
  adds per-user Lakebox workloads.
- [@dbx-tools/appkit-model-gateway](../packages/js/node/appkit-model-gateway/README.md)
  exposes OpenAI, Anthropic, embedding, and Codex routes.
- [@dbx-tools/appkit-memory](../packages/js/node/appkit-memory/README.md)
  adds Databricks-first durable memory tools.
- [@dbx-tools/search](../packages/js/node/search/README.md) and
  [@dbx-tools/email](../packages/js/node/email/README.md) add search and
  communication tools.

## Add the browser UI

Use [@dbx-tools/ui](../packages/js/ui/appkit/README.md) for common AppKit UI,
branding, authentication, email, and search. Use the separate Mastra or Lakebox
UI package when the backend registers that capability.

Import the owning package stylesheet after the AppKit UI theme. Browser clients
read plugin routes from published client configuration. Do not copy server route
strings or send Databricks credentials to the browser.

For the Mastra agent in the previous example, render a route-level chat:

```bash
bun add @dbx-tools/ui-mastra
```

```tsx
import { MastraChat } from "@dbx-tools/ui-mastra/react";

export function ChatPage() {
  return <MastraChat agentId="analyst" threadPlacement="auto" showModelPicker />;
}
```

Use `MastraAssistant` when chat must stay available across application routes.
Its desktop dock mode resizes the application pane instead of covering it.

## Configure identity and resources

AppKit supplies the application service principal and on-behalf-of-user
execution contexts. Each plugin guide states which identity it uses.

Bundle-managed Databricks Apps keep the runtime command in `app.yaml`. Define
environment variables and resource bindings under the app resource in
`databricks.yml`.

The server owns workspace credentials and publishes only typed client
configuration to the browser. Direct Genie chat requires the signed-in user's
on-behalf-of-user identity. Agent tools can use the identity policy configured
by their owning plugin.

## <a id="additional-resources"></a> Additional resources

- [Build agents and Genie experiences](agents-and-genie.md)
- [Run per-user Lakebox workloads](lakebox.md)
- [Connect model clients to Databricks](model-gateway.md)
- [Add memory, search, and approved actions](memory-search-and-actions.md)
- [Use the dbx CLI and local services](cli-and-local-services.md)
