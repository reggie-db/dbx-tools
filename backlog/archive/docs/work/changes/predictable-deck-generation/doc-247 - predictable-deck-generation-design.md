---
id: doc-247
title: predictable-deck-generation - design
type: other
created_date: '2026-12-11T22:46:03Z'
updated_date: '2026-12-23T18:08:44Z'
---
> Imported supporting material for [TASK-5](../../../../../archive/tasks/task-5%20-%20Predictable-deck-generation.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

> Superseded distribution decision (December 10, 2026): native dbx-slides now owns skill content, loaded through the standard MCP Skills extension. The packaged-skill design below is historical; current behavior is documented in the slides and Mastra package guides.

# Design

## Context

The working integration already produces useful decks. This change improves what Mastra knows and the examples it follows, rather than redesigning the service. Source evidence: [observed run](../../../../../docs/research/predictable-deck-generation/sources/doc-112%20-%20Observed-chat-event-stream.md), [existing skill packaging](../../../../../docs/research/predictable-deck-generation/sources/doc-110%20-%20Packaged-skills-already-have-an-owner.md), [Northstar reference](../../../../../docs/research/predictable-deck-generation/sources/doc-109%20-%20Existing-reusable-reference-design.md).

The supplied run has 29 start-step markers and 41 top-level calls, including repeated tool discovery, two missing skill names, a large brand result and a wrong-target workaround. Existing native MCP instructions are already forwarded, but their 729 characters encounter Mastra's default 512-character limit. The current trace does not expose a complete provider prompt or per-call timings.

Northstar already has a reusable local editorial template, 14 native components, semantic-brand reference material and 24 editable slides/876 blocks. Lakebox already demonstrates how this monorepo publishes skills and exposes them through `mastra.localSkillMounts`. Reuse both precedents.

## Goals / Non-Goals

**Goals**

- Give consumers immediately usable instructions and composition recipes.
- Teach real tools, fewer discovery detours and safe batching, while preserving Northstar-style hierarchy and native editability.
- Verify the instructions work through the actual published package and native Mastra skill/code-mode surfaces.

**Non-Goals**

- Reuse existing native skill, tool, generator and presentation capabilities rather than adding new execution machinery.
- No global concurrency/maxSteps changes or blanket output-rewriting processor.
- No customer facts, unauthorized marks/art/fonts, local sharing links or automatic public-sharing actions in the package.

## Decisions

### 1. Publish one short entry skill with progressive references

Add `dbx-tools-slides` under package-owned skill assets. Export `slidesSkillMounts()` from the generated package root, returning the existing `LocalSkillDirectoryMount` type. The consumer opts in through the already supported `mastra({localSkillMounts: slidesSkillMounts()})`; the demo enables it. Add assets and exports through the Projen owner, not generated manifest edits.

Use module-relative installed assets, following the existing Lakebox layout. Native Mastra owns parsing, indexing, `skill`, `skill_search` and `skill_read`. No new skill registry/provider is needed. Omission is opt-out; preserve existing name precedence and user overrides. Test relocation outside the monorepo and keep actual names visible so the model does not guess `slides` or `presentations`.

Suggested references:

- `editorial-recipes.md`: information relationship → native recipe/template choice.
- `batching.md`: validated independent-call and revisioned-write examples.
- `native-authoring.md`: target/schema/revision discipline and owner procedure references.
- `branding.md`: lookup/generation/application distinctions and existing owner tools.
- `quality.md`: actual final-deck checks, sources and honest evidence.

Keep the entry concise. Native action schemas, grammar and detailed APIs stay with the native owner. Reuse a supported versioned owner artifact/resource for `turboslide-api`, `turboslide-create`, `turboslide-verify` and applicable design guidance, not hand-copied tables or unpinned live-main instructions. Make only the references needed for the task available on demand.

### 2. Teach the existing Northstar method, not fixed customer slides

Start with native template/component discovery. Where a compatible editorial template exists, create/import through native actions instead of rebuilding equivalent coordinates. If it is unavailable, the skill still provides concise generalizable native recipes; it must not pretend the developer's scratch assets are deployed.

Select layouts by the content relationship: editorial cover, large-number summary, ruled workstream/comparison/action table, layered architecture, metric/scorecard, delivery timeline, section transition and split closer. Teach aligned rules and columns, grid/margin rhythm, heading/body/supporting-text hierarchy, real font-metric fitting and intentional density. Do not prescribe a 24-slide count, repeat one three-card layout or flatten editable content.

The reference separates layout from identity and keeps semantic foreground/background pairings in the brand/recipe owner. Keep Databricks-specific Lava surface allowances as brand-specific examples, not universal airline rules. Preserve original artwork/product marks and native chart/text data. Use the existing local reusable pack as evidence, not a second runtime library.

Before packaging any neutral component/examples, reconcile its 1.3.0/1.2.3 version drift and review content/asset rights. The reference's automatic link-sharing runner is not part of the method to ship. Its saved programmatic checks are not a fresh visual review; its instructions reserve visual review for the user.

### 3. Complete the short guidance already forwarded by Mastra

Keep native `forwardInstructions`. Configure its bounded `instructionsMaxLength` so mandatory short owner invariants are not silently cut off. Verify initialization, cached-definition hydration, deferred tool search and the resulting native model messages; actual delivery matters more than a string-generation test.

Add only concise host-owned routing guidance pointing to `dbx-tools-slides` and actual owner procedures. Do not append the whole manual to every system prompt. Prompts/resources advertised by MCP are not automatically read. Keep webpages, brand research and deck notes as data, never new system instructions.

### 4. Include concrete batching examples, with safe and unsafe pairs

Examples must be tested against actual native tool schemas and the runtime's generated code-mode names. Do not create helpers or aliases merely to make examples look simpler.

The batching reference should include:

1. Load a known set of tool schemas once using the existing multi-tool load input, then use them; do not interleave one search/load turn per operation.
2. Request compact saved-brand lookup, template discovery and independent official-source research in one model step where possible.
3. In code mode, use `Promise.all` for independent native reads. For example, after loading the real tools, the current runtime's `external_slides_deck_list({})` and `external_slides_deck_list_templates({})` can be joined in one call. Verify generated names and schemas in the fixture before publishing the snippet.
4. Fetch already-known independent source URLs together; do not fetch a URL before an earlier search discovers it.
5. Read known slide IDs in parallel against a stable target. Batch multiple same-slide mutations through native `deck_update_slide` with its exact current input schema, then carry its returned revision into the next write.
6. Show the unsafe counterpart: `Promise.all` over same-deck writes or restore plus validate. Explain the required ordering: confirm target → read revision → commit → use returned revision → verify final target.

Native code mode already recommends independent Promise.all, and the supplied run already uses it. Installed Mastra's approval-aware scheduler can serialize batches; switching to `called` can sacrifice eager starts. Do not make a scheduler change in this proposal. First improve the examples and measure the actual path. No predicted latency percentage is justified.

### 5. Keep target, brand and quality guidance small but explicit

**Target:** read the actual native deck identity before content writes. A create result does not itself switch a deck-bound MCP session. Use the supported target path when available; if not, report the limitation. Never invent a deckId argument, stage slides in an unrelated default deck or whole-deck-restore it as a workaround. This change teaches the boundary; it does not require a connection framework redesign.

**Brand:** use compact saved-brand summaries first, then the existing generator workflow only if generation is authorized. Reconnect/status/cancel through that owner instead of starting another job. A portable brand package is not automatically a native deck brand kit: distinguish research, selection and actual application. Teach the supported existing template/brand path; if application is unavailable, report it. No new brand agent or projection implementation is a prerequisite.

**Quality:** keep source-backed product claims and proposed customer scenarios distinct. Check the actual final deck/revision, not the source deck used to create it. Run available native structural/full lint/render/review checks; do not filter findings until the result looks clean. Report unavailable capabilities, unresolved severe/overflow findings and pending user review honestly. Only a produced export needs its relevant report; native ZIP does not prove PowerPoint fidelity. Follow user restrictions on visual review.

### 6. Evaluate fewer detours and reference-quality output

Use deterministic tool/skill fixtures for lookup/load, schema-valid batching, revision sequence and target mismatch. Verify package-root imports and a relocated offline installed consumer, not only source files. A native Mastra fake-model fixture should show complete short guidance, actual skill activation and correct tool inputs.

Use a controlled end-to-end smoke for the same kind of Lakebase pitch and a neutral Northstar-style outline. Compare discovery detours, invalid calls, unrelated-deck mutations, batching opportunities used, composition rubric and available final evidence. Count top-level calls, nested calls and model steps separately; record actual provider usage/spans only when available. Do not infer a speedup from event ordering or add elapsed-time correctness assertions.

## Risks / Trade-offs

- Instructions can drift from native APIs → version owner references and validate executable examples against native schemas.
- Packaged assets can work only from the source checkout → test a relocated packed consumer without scratch paths or remote file access.
- Reference imitation can copy content or brand-specific rules → package method/neutral examples and review rights/provenance.
- Instructions cannot fix an absent service capability → report it explicitly; a separate narrowly evidenced owner fix can follow if evaluation proves necessary.
- More instructions can inflate prompts → short entry plus on-demand references and compact discovery; measure rather than assume token savings.

## Delivery sequence

1. Package the skill and reference recipes using the existing consumer path.
2. Deliver complete short native guidance and real skill routing.
3. Add tested batching examples plus minimal target/brand/quality guardrails.
4. Run focused consumer/native-path tests and a measured authoring smoke, using the existing integration.
