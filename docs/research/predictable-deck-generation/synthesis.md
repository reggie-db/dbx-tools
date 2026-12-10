# Synthesis: predictable deck generation

The packaged-skill distribution recommendation below is superseded by native
MCP Skills discovery and lazy reads. See the [current answer](index.md#current-answer).
The original findings remain as historical evidence.

## Selected scope after user review

**Improve the instructions before changing the architecture.** Ship real discoverable plugin skills, teach the existing Northstar template/component method, provide validated batching examples, and preserve complete short native MCP guidance. Leave the working iframe/proxy/network and execution architecture alone.

The initial investigation also evaluated scoped workflows, target-aware client changes and brand projection. Those findings remain below as context and optional follow-up, **not implementation prerequisites**. This narrower scope follows the user's final direction and supersedes the earlier broad hybrid recommendation.

## Findings used in the proposal

### Packaged skills have an existing distribution path

Use the existing package-root skill-mount pattern demonstrated by Lakebox and `mastra.localSkillMounts`. Native Mastra already owns parsing, indexing, search, activation and reference reads. Ship a short `dbx-tools-slides` entry with on-demand editorial, batching, targeting, branding and quality references. Test a relocated offline installed consumer, actual skill names and existing precedence/opt-out behavior; do not add another registry. [Packaging](sources/packaged-skills.md), [agent API](sources/mastra-agent.md).

**Confidence:** high at source level; publication behavior still needs the planned consumer test.

### Northstar provides reusable composition rather than a new layout-engine requirement

The reference has 24 native editable slides/876 blocks, a local editorial template and 14 reusable components. Teach native template discovery, information-matched recipes, grid/type hierarchy, aligned rules/tables, architecture, scorecards/timelines and a deliberate closing slide. Preserve content/identity separation and brand-specific surface pairings.

Do not assume scratch assets are deployed, copy customer facts or require a fixed slide count. Review asset rights and reconcile 1.3.0/1.2.3 reference drift before packaging neutral material. Exclude the scratch runner's automatic public sharing. Stored checks are not a fresh visual review; Northstar reserves that review for the user. [Reference](sources/northstar-reference.md).

**Confidence:** high for native structure and documented methods; visual acceptance is the user's assessment, not a fresh agent check.

### Short MCP guidance already exists but is truncated

Native forwarding is already enabled. The owner's 729-character invariants encounter a default 512-character limit. Fix that small configuration gap, verify initialization/cached hydration/final model-message delivery, and point to real packaged skill names. The trace tried missing `slides` and `presentations` skills. Detailed MCP prompts/resources are explicit APIs, not automatically loaded procedures. [MCP reference](sources/mastra-mcp-client.md), [installed source](sources/mastra-installed.md), [tool search](sources/mastra-tool-search.md), [protocol](sources/mcp-lifecycle.md), [trace](sources/trace.md).

**Confidence:** high in inspected source; the failed run's full provider prompt is unavailable, so do not claim all instruction forwarding was absent.

### Examples can reduce discovery turns and teach safe batching

The supplied run has 29 start-step markers, 41 top-level calls, five load-tool calls and three tool-search calls. It already emits same-step batches and uses Promise.all inside code mode. Teach multi-tool loading once, independent compact brand/template/source discovery, known independent source reads and stable-target slide reads. Use native per-slide mutation arrays for supported edits, then ordered revisions and a final-target verification barrier. Include unsafe same-deck Promise.all counterexamples.

Installed scheduler behavior is approval-aware; `called` may increase one kind of concurrency while losing eager starts. Do not change global scheduling or promise a speedup. Validate the snippets and measure comparable actual runs. [Trace](sources/trace.md), [installed source](sources/mastra-installed.md), [stream API](sources/mastra-stream.md).

**Confidence:** high for available APIs/examples; actual latency improvement unknown.

### Minimal target/schema/brand/quality instructions address observed detours

Creating a new deck did not change the bound MCP target. The agent inserted slides into `dbx-tools`, copied them out and restored the source. Teach explicit identity confirmation and native input/target mechanisms; prohibit unrelated-deck staging and fabricated deckId arguments. If target switching is unavailable, surface that concrete gap rather than make a broad client redesign part of this instruction change. [Trace](sources/trace.md), [native owner](sources/slides-generator-owner.md), [host](sources/host-checkout.md).

Teach compact saved-brand lookup and the existing generator lifecycle for authorized generation. The retry returned roughly 521 KB of JSON including image data, but the final ZIP does not traceably reference application of that generated package. Portable BrandContext and native BrandKit differ; distinguish research/selection from actual application rather than inventing a new bridge in this change. A scratch projection exists as possible future owner work. [Trace](sources/trace.md), [bundle](sources/deck-bundle.md), [owners](sources/slides-generator-owner.md), [reference](sources/northstar-reference.md).

Teach actual-final-deck verification. The supplied successful validate result referred to the restored source; the final-target path attempt failed. Lint returned 455 findings and a later response checked only four targeted geometry rules. The saved ZIP is a useful 15-slide artifact, not proof of complete final lint/render/export verification. Respect available native capabilities and user-reserved review; report gaps honestly. [Trace](sources/trace.md), [bundle](sources/deck-bundle.md).

**Confidence:** high for observed events and structural artifacts; no later user-side checks are assumed.

## Investigated alternatives not selected as prerequisites

- Native workflows can parallelize known stages and support branches/foreach. Host per-agent workflow/skill pass-through gaps and approval/durability concerns would require additional integration work. A mandatory workflow is unnecessary for shipping better instructions first. [Control flow](sources/mastra-control-flow.md), [foreach](sources/mastra-foreach.md), [workflow composition](sources/mastra-workflow-agents.md), [errors](sources/mastra-workflow-errors.md).
- A supervisor/subagent could isolate creative or brand tasks, but the brand generator already owns durable research jobs. No separate brand agent or job facade is required. [Multi-agent](sources/mastra-multi-agent.md), [subagents](sources/mastra-subagents.md), [supervisor migration](sources/mastra-supervisor-migration.md), [run lifecycle](sources/mastra-workflow-run.md), [resume](sources/mastra-suspend-resume.md).
- Native slides MCP is backend-local and the full iframe uses the one public AppKit port. The existing UI works; network/proxy redesign was explicitly removed from the OpenSpec. Retain the route/source study only as historical context. [Network boundary](sources/mcp-network-boundary.md).

## Evidence quality and limitations

Three independent research slices plus a separate adversarial integrator checked instructions, native ownership and concurrency. They inspected installed Mastra core 1.86.0/MCP 2.11.0, current local owners, the supplied run/ZIP and the user's reference. Official docs and installed source share the Mastra publisher and are not independent corroboration. Public web tool calls returned no content; researchers retrieved official Markdown directly. [Documentation index](sources/mastra-doc-index.md) was discovery only.

No live replay, exact deployed artifact match, complete provider prompt capture, new visual acceptance or measured speed/cost comparison was performed. No runtime code, service restart, build, deployment or release was changed during planning. Scope history and counterarguments remain in [counter-evidence](counter-evidence.md) and [log](log.md).

## Promoted knowledge

The selected plan is in [proposal](../../../openspec/changes/predictable-deck-generation/proposal.md), [design](../../../openspec/changes/predictable-deck-generation/design.md), [skill-guided authoring delta](../../../openspec/changes/predictable-deck-generation/specs/deck-authoring-orchestration/spec.md) and [tasks](../../../openspec/changes/predictable-deck-generation/tasks.md). Main specs/runtime remain unchanged pending review/apply. The earlier presentation-network delta was removed, not left as a second plan.
