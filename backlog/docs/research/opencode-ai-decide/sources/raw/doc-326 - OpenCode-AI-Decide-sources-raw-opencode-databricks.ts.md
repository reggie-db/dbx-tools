---
id: doc-326
title: OpenCode AI Decide - sources/raw/opencode-databricks.ts
type: other
created_date: '2026-12-11T22:57:07Z'
updated_date: '2026-12-11T22:57:08Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/raw/opencode-databricks.ts`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `888e05f64afd06274f62d34377da96680f9f38a1b322a115a57080abe1b1268d`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````typescript
import { Effect } from "effect"
import { define } from "@opencode/plugin/effect/plugin"

export const DatabricksPlugin = define({
  id: "opencode.provider.databricks",
  effect: Effect.fn(function* (ctx) {
    yield* ctx.integration.transform((editor) => {
      // models.dev also lists DATABRICKS_HOST, which only fills the base URL template.
      editor.method.update({ integrationID: "databricks", method: { type: "env", names: ["DATABRICKS_TOKEN"] } })
    })
    yield* ctx.provider.transform((evt) => {
      // The template adds its own scheme, but Databricks tooling documents DATABRICKS_HOST with one.
      const host = process.env.DATABRICKS_HOST?.replace(/^https?:\/\//i, "").replace(/\/+$/, "")
      if (!host) return
      const baseURL = evt.get("databricks")?.provider.settings?.baseURL
      if (typeof baseURL !== "string" || !baseURL.includes("${DATABRICKS_HOST}")) return
      evt.update("databricks", (provider) => {
        provider.settings = { ...provider.settings, baseURL: baseURL.replaceAll("${DATABRICKS_HOST}", host) }
      })
    })
    yield* ctx.model.transform((models) => {
      for (const item of models.list("databricks")) {
        // Databricks caches Claude only through explicit `cache_control` breakpoints.
        if (!(item.modelID ?? item.id).includes("claude")) continue
        models.update(item.providerID, item.id, (model) => {
          model.compatibility = { cacheFormat: "anthropic", ...model.compatibility }
        })
      }
    })
  }),
})
````

