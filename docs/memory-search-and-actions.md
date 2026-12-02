# Add memory, search, and approved actions

Give an AppKit or Mastra agent the smallest set of tools it needs for durable
facts, governed application search, public web research, and approved writes.
Each capability remains an AppKit plugin, so tool calls keep the plugin's
identity, policy, cancellation, and telemetry behavior.

## Choose the capability

Start with the source or effect that the agent needs:

| Need                                                                         | Use                            | Boundary                                                         |
| ---------------------------------------------------------------------------- | ------------------------------ | ---------------------------------------------------------------- |
| Durable user or domain facts                                                 | `@dbx-tools/appkit-memory`     | Separate from Mastra thread history and semantic recall.         |
| Standard Databricks Vector Search queries                                    | Native AppKit `aiSearch`       | Uses the configured AppKit index and identity mode.              |
| Agent search tools, federated search, index lifecycle, or Lakebase full text | `@dbx-tools/search`            | Extends a native or Lakebase AppKit AI Search provider.          |
| Public web search or page retrieval                                          | `@dbx-tools/appkit-web-search` | Applies URL policy and optional approval before outbound access. |
| Model-drafted email                                                          | `@dbx-tools/email`             | Uses a suspended Mastra tool or an AppKit write approval gate.   |

Use Mastra memory for conversation history and semantic recall. Add the memory
plugin when the agent must save facts that outlive one thread or be recalled by
another thread for the same actor.

## Add durable memory

Register the memory plugin:

```ts
import { server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";
import { memory } from "@dbx-tools/appkit-memory";

await appkit.createApp({
  plugins: [
    server(),
    memory({
      databricks: "auto",
      graphiti: true,
    }),
  ],
});
```

The plugin publishes `remember` and `recall_memory`. In `auto` mode, it uses
Databricks Agent Memory when the actor can access the store. A 403 or 404
selects the lazy Graphiti fallback. Other Databricks errors remain errors so a
temporary outage does not split one actor's memory across backends.

Mastra thread storage and PgVector recall remain separate from these tools.

## Choose a search provider

Use native AppKit AI Search for standard Databricks Vector Search queries. Add
[@dbx-tools/search](../packages/js/node/search/README.md) when the application
needs agent tools, federated search, index lifecycle operations, seeding, or a
Lakebase full-text provider.

Choose one AppKit-compatible read provider:

- Native `aiSearch` for Databricks Vector Search.
- `lakebaseAiSearch` for PostgreSQL full-text search with the same aliases,
  routes, and response contract.

Register `search()` beside that provider when agents need `search`,
`universal_search`, or lifecycle tools.

## Add web search

Register
[@dbx-tools/appkit-web-search](../packages/js/node/appkit-web-search/README.md)
when an agent must search or fetch public web content.

`web_search` uses a web-capable Databricks model and returns an answer with
citations. `web_fetch` reads a page. Configure an allowlist and approval policy
when unrestricted URLs are not appropriate.

## Add approved email

Register [@dbx-tools/email](../packages/js/node/email/README.md) and add
`emailTool()` to the agent. Set Mastra's `requireApproval` when sending must
pause for review.

Lakebase-backed Mastra storage persists the suspended run. The Mastra UI
renders the draft, lets the user approve or deny it, and resumes the same run.

## Compose the tools in Mastra

Request each plugin toolkit from the agent, then register the same plugins with
the AppKit application. This example combines durable memory with native Vector
Search and the search extension:

```ts
import { createApp, server } from "@databricks/appkit";
import { aiSearch } from "@databricks/appkit/beta";
import { memory } from "@dbx-tools/appkit-memory";
import { agents, mastra } from "@dbx-tools/appkit-mastra";
import { search } from "@dbx-tools/search";

const support = agents.createAgent({
  instructions: "Use memory and search when they help answer the request.",
  async tools(plugins) {
    const [memoryTools, searchTools] = await Promise.all([
      plugins.memory?.toolkit(),
      plugins.search?.toolkit(),
    ]);
    return {
      ...memoryTools,
      ...searchTools,
    };
  },
});

await createApp({
  plugins: [
    server(),
    aiSearch({
      indexes: {
        docs: { indexName: "main.support.docs" },
      },
    }),
    search({ index: "main.support.docs" }),
    memory(),
    mastra({ agents: { support } }),
  ],
});
```

Tool execution returns to the owning AppKit plugin, which preserves
on-behalf-of-user identity, cancellation, telemetry, and trusted resource
scope. Add the web-search or email plugin only when the agent needs that
capability. Approval-gated tools require durable Mastra storage so the same run
can resume after the user approves or denies the call.

## Review boundaries

- An Agent Memory `actor_id` partitions storage. It is not an authorization
  boundary.
- Native AI Search uses the app service principal by default. Set an index's
  `auth` to `on-behalf-of-user` when queries must use the signed-in user's
  permissions.
- Lakebase full-text search can use service-principal or on-behalf-of-user
  routing.
- Destructive tools require approval through the Mastra adapter. Routine writes
  require explicit Mastra approval policy when human review is required.
- Browser clients receive plugin routes from client configuration. They do not
  receive Databricks credentials.

## <a id="additional-resources"></a> Additional resources

- [@dbx-tools/appkit-memory](../packages/js/node/appkit-memory/README.md)
- [@dbx-tools/search](../packages/js/node/search/README.md)
- [@dbx-tools/appkit-web-search](../packages/js/node/appkit-web-search/README.md)
- [@dbx-tools/email](../packages/js/node/email/README.md)
- [@dbx-tools/ui-mastra](../packages/js/ui/mastra/README.md)
