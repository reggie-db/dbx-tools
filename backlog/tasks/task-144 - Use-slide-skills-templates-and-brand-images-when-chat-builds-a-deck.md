---
id: TASK-144
title: Use slide skills, templates and brand images when chat builds a deck
status: In Progress
assignee:
  - '@opencode'
created_date: '2026-12-29T06:03:14Z'
updated_date: '2026-12-30T01:05:36Z'
labels: []
dependencies: []
priority: high
type: bug
ordinal: 11000
---

## Description

<!-- SECTION:DESCRIPTION:BEGIN -->
Asked in the deployed demo on December 29, 2026: "now craete a net new deck with some official sounding but made up slides using sheetz branding. max 7 slides". The result used the Sheetz colors but no images, none of the user templates, and plain text on flat red. The user described the result as poor. The title slide also carried an unrequested "Fictional executive brief ... Not an official Sheetz presentation" disclaimer, and "Fictional" is in the deck name. The cause is not yet known: whether the agent loads the native authoring skills, whether templates are visible to it, and whether brand artwork reaches the deck.
<!-- SECTION:DESCRIPTION:END -->

## Acceptance Criteria
<!-- AC:BEGIN -->
- [x] #1 The trace of the reported run shows which skills, templates and brand assets were read, and the cause is recorded
- [ ] #2 The same request uses a suitable available template, or says that none is available
- [ ] #3 The deck contains the verified brand logo and relevant imagery, checked in rendered slides
- [ ] #4 Rendered slides are reviewed and layout problems fixed before the agent reports completion
- [ ] #5 No fictional or unofficial label is added unless the user asks for one
<!-- AC:END -->

## Definition of Done
<!-- DOD:BEGIN -->
- [ ] #1 Acceptance criteria verified with recorded evidence.
- [ ] #2 Affected current documentation updated.
- [ ] #3 Validation results and remaining acceptance gates recorded.
<!-- DOD:END -->

## Implementation Plan

<!-- SECTION:PLAN:BEGIN -->
Verify deployed trace and the native slides runtime, connect reusable templates and saved assets to chat, then check a newly authored deck in rendered output before closing.

Use the native skill catalog and its editorial variants as design sources. Compare the same saved-brand brief in direct builds with two models, inspect the output against the corporate reference layouts, then refine template selection and visual review.
<!-- SECTION:PLAN:END -->

## Implementation Notes

<!-- SECTION:NOTES:BEGIN -->
Causes from trace 9b0a1c84 (reported Sheetz run) and the earlier turns of the same thread: (1) the embedded slides server registers no asset.* or brand.* actions, so no tool could add a logo or picture or apply the brand kit. (2) slides_deck_list_templates returned an empty list; the packaged runtime ships only decks/dbx-tools and no decks/templates. (3) The agent read the authoring, presentation-design and layouts resources but never opened the business-value catalog with its 30 native components and 5 recipes; the Sheetz deck reused that earlier context and read no skills. (4) "Fictional" was the model wording; no prompt or skill asks for it. (5) The full-deck contact sheet timed out, so nobody looked at the finished slides.

dbx-tools side: saved brand images carry a fileRef that the slides plugin replaces with the caller's file on the MCP request; MCP timeout raised to 120s. dbx-slides main (91f02b43..5e83e8f3) registers asset, brand and font actions, ships blank, executive-brief, project-proposal and business-review templates, and updates the authoring skills. Not released, so the deployed demo does not have the dbx-slides changes yet.

Two more causes found by running the original prompt locally with databricks-gpt-6-astra against the unreleased slides build. (6) deck_create.from and 148 other tool properties reached GPT models as empty objects: dbx-slides described referenced inputs with allOf, which Mastra's OpenAI schema layer drops. Fixed in dbx-slides a52e951d (not released). (7) Render and contact-sheet images never reached the model: Mastra keeps only the text of a structured MCP result. Fixed in dbx-tools 2b161ec54. With both fixes the run created the deck from executive-brief, added the saved Sheetz mark, and added no fictional label. Open: no photos or app imagery are used, and the cover mark is a low-resolution app icon. The deployed demo has none of the dbx-slides changes until that package is released.

Local rerun of the original prompt with databricks-gpt-6-astra, Code Mode auto as in the demo, unreleased dbx-slides b145f2a0 and dbx-tools d79d086a1: 60 tool calls, finished normally. Deck created from executive-brief, 6 slides, saved Sheetz mark on the cover and in the footer, App Store food and delivery image on the cover, no fictional or unofficial label. The model received every rendered slide in light and dark. All six light slides were then reviewed by hand. Defect found: footer descenders were clipped; fixed in dbx-slides and confirmed in a new render. Remaining weaknesses: imagery only on the cover, the cover mark is slightly soft because the saved logo is a 256px icon. Criteria 2-5 stay unchecked until the released packages are verified on the deployed demo.

User report, live demo with dbx-slides 0.1.6: templates do not look like the designed slides in the dbx-slides repo. Cause: executive-brief, business-review and project-proposal are generated from the plain wireframe components; the 24 designed slides in decks/dbx-tools ship only as an example deck and are not offered as templates or in the skill catalog. In that run the agent also never read dbx-slides-business-value, named the deck fictional, and stopped on a gpt-5-6-terra rate limit after two of six slides, leaving raw slots. Designed layouts are being turned into templates and catalog entries from one source.

Superseded direction: the user does not want slide templates added. Template work was stopped and removed. Deck creation moves to a dedicated builder agent, tracked separately.

The latest request explicitly resumes template work and asks for more variety from existing dbx-slides skill resources.

December 29, later: the builder now takes slides from 20 room-scale editorial layouts in dbx-slides (examples/databricks-sales-components), starter templates are built from them, and brand generation saves up to six website photos. Local direct builds with a saved Delta brand on databricks-gpt-6-luna and databricks-claude-opus-5-5, 7 and 15 slides, reviewed as contact sheets: 15 distinct-layout slides, real aircraft and staff photos, no fictional label. Before this work the same brief produced small type on white with repeated cards. Fixed in dbx-slides: JPG renders were labeled image/png and Claude rejected the request mid-run. Still weak: runs of white slides, photos that rarely show airports, and occasional overlapping labels. Criteria 2-5 stay open until verified on the deployed demo with released packages.
<!-- SECTION:NOTES:END -->
