---
id: doc-67
title: Created slide deck receives no content writes
type: other
created_date: '2026-12-11T22:43:52Z'
updated_date: '2026-12-11T22:47:51Z'
---
> Imported supporting material for [TASK-83](../../../tasks/task-83%20-%20Created-slide-deck-receives-no-content-writes.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

---
status: fixed-unverified
created: 2026-12-09
specs: packages/js/node/appkit-slides/README.md
---

# Created slide deck receives no content writes

The local native fix and host guidance are validated. A demo-only deployment
completed, but its native targeting path has not been verified by an agent turn.
Unattended model authoring is not yet verified.

## Reproduction and evidence

The supplied durable export for turn `b588e19d-a522-470b-a45d-ff851b55983f`
contains 945 events, 16 tool calls and 6 model steps. The requested task was to
research Genie One and create a Jimmy John's-branded presentation.

`slides_deck_create` succeeded with id
`jimmy-john-s-databricks-genie-one`, revision 0 and one blank slide.
The next `slides_deck_get_info({})` still returned the unrelated `dbx-tools`
deck at revision 204. No slide content write followed. The agent avoided
mutating the wrong deck, but the connection offered no way to target the new
deck without establishing another bound session.

The brand generator separately reported that no readable brand evidence was
available, then returned a generic tool error. A targeted-deck fix does not
establish that branding generation or application succeeds.

## Correction

- The native dbx-slides MCP owner declares optional, nullable `targetDeck` in
  its generated and served tool schemas.
- Each call resolves its target using the initialized session's trusted storage
  context. Creation and targeted calls do not change the cached session default.
- Unknown, inaccessible, malformed and unsupported targets fail without fallback.
  The transport removes its routing argument before strict action validation.
- The packaged host skill instructs the agent to carry the created id through
  all reads, revisioned writes and final checks when native schemas expose it.
  No host MCP adapter, schema translator or new connection cache is added.

## Verification

Native Streamable HTTP regression coverage creates a new deck, changes its
visible heading and lead, validates revision 1 and checks concurrent targets,
default preservation, cross-user denial, stale revisions and unknown fields.
Single-deck transport tests cover nullable/default targets and explicit refusal
when another target cannot be resolved.

A separate local smoke used the published `SlidesPlugin` and `registerMCP`
imports against the changed native server, with temporary file storage. Cold
discovery and warm hydration exposed 96 tools. The warm tool created and
authored the target; native validation passed at revision 1 with no issues.
The default deck was unchanged and native write approval remained enabled.
This exercised tool execution directly, not autonomous model output or
approval/resume behavior.

The local demo at `http://127.0.0.1:8585` now runs the dbx-slides checkout
through its native `bun run server` task, selected by the ignored root `.env`
setting `DBX_TOOLS_SLIDES_SOURCE_DIR`. The host started without a child; the
first slides request launched the source server on a random loopback port.
A direct local MCP protocol smoke discovered 96 native tools, created
`local-checkout-validation`, wrote a visible heading and lead to it, and
validated revision 1 with no issues. The original `dbx-tools` deck remained
the session default. The local Slides page rendered the 48-slide default
deck in its editor iframe. The direct protocol smoke did not execute an
autonomous model turn or its approval/resume sequence.

A separate unpublished native bundle was staged into a demo-only deployment
`01f1f3d5d7e61815a46cd37337133787`, which reported "App started
successfully" and "Deployment complete." That action began before the later
local-first instruction. Do not infer native MCP discovery or model-driven
deck authoring from deployment readiness; no subsequent deployment or release
is authorized until local validation is accepted.

Native server and MCP TypeScript compilation passed. The focused native suites
passed 34 tests, and host packaged-skill suites passed 15 tests.
Native changed-file lint reported three existing findings in unchanged lines
of `packages/schema/src/actions.ts`; the other changed source modules were clean.

## Local model follow-up

Phoenix trace `f1ca9928c1f35208bc65ea2401bd183b` reached the newly created
`hello-world` target correctly. Its title update included a mutation setting
the required `/mark` object to `null`, so native validation rejected the write
without advancing revision 0. This is a separate failure from session targeting;
the trace does not establish a storage or materialization failure.

The reducer previously selected the secondary missing-title reference finding
as its primary error because that finding sorted first. It now prefers the
underlying non-reference validation error, exposing `slides/title.json/mark`.
All findings remain available. The packaged host reference also instructs
agents to preserve required fields and repair the current revision in place.
The native reducer suite passed 71 tests; schema source/test typechecking,
changed-file lint, and formatting passed. Autonomous authoring still needs a
successful approval/resume turn.

## Remaining delivery boundary

The failing deployment used native sidecar `v2026.12.8-dbx.17`. The demo-only
validation deployment is not a published native release. Publishing and
adopting a native artifact containing the fix, then verifying a real approved
model turn, remain. Do not count a successful deployment or direct tool smoke
as delivered customer content.
