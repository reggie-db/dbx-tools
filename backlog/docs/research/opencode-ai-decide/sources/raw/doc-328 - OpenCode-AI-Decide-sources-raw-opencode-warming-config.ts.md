---
id: doc-328
title: OpenCode AI Decide - sources/raw/opencode-warming-config.ts
type: other
created_date: '2026-12-11T22:57:11Z'
updated_date: '2026-12-11T22:57:11Z'
tags:
  - opencode
  - databricks
  - ai-decide
  - research
---
> Historical evidence or prototype snapshot. The current handoff and accepted replacement decision control scope; this document is not a new verification or comparison requirement.

## Original: `docs/research/opencode-databricks-routing/sources/raw/opencode-warming-config.ts`

Source repository: `/Users/reggie.pierce/Projects/dbx-lakebrain`. SHA-256: `2c20ee117f5e7fbd6cb973299386808143a180155f0010c7d70f9f56c0462827`. Captured during the December 11, 2026 experiment; imported without rerunning it.

````typescript
export * as ConfigWarming from "./warming.js"

import { Schema } from "effect"
import { optional } from "../schema.js"

export class Info extends Schema.Class<Info>("Config.Warming")({
  prompt: Schema.String.pipe(optional).annotate({
    description: "Prompt sent for keep-alive requests",
  }),
  interval: Schema.Union([Schema.Literal("auto"), Schema.DurationFromString])
    .pipe(optional)
    .annotate({
      description:
        'Idle time between keep-alive requests (default: "auto"). "auto" uses 90% of the model\'s cache.ttl, or 4 minutes when it has none.',
    }),
  duration: Schema.DurationFromString.pipe(optional).annotate({
    description: 'Time after the last active request to keep a session warm (default: "30 minutes")',
  }),
}) {}

export const Warming = Schema.Union([Schema.Boolean, Info])
````

