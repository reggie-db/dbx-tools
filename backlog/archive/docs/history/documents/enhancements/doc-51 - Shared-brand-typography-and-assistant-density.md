---
id: doc-51
title: Shared brand typography and assistant density
type: other
created_date: '2026-12-11T22:43:41Z'
updated_date: '2026-12-11T22:58:23Z'
---
> Imported supporting material for [TASK-69](../../../../tasks/task-69%20-%20Shared-brand-typography-and-assistant-density.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Shared brand typography and assistant density

Date: 2026-12-01

Status: Completed

Archived: 2026-12-01

## Outcome

- `BrandContext` now accepts optional semantic body, title, caption, density,
  and chart-palette values without changing existing consumers that omit them.
- The AppKit branding bridge publishes those values as CSS custom properties,
  and the Mastra assistant consumes them across prose, suggestions, tables,
  composer input, tool summaries, headers, and charts.
- `ChatView` accepts replacement or omitted empty content. `MastraAssistant`
  supports an icon-free compact header and host-aligned toolbar height.
- Chart titles wrap in narrow panels and retain their full accessible label.
  Semantic chart colors lead the series cycle only when configured.
- Package documentation records stylesheet order, cascade behavior, host reset
  handling, and the public configuration surface.

## Problem

An AppKit application using the same BrandContext for its application and Mastra
assistant still needs application CSS to make their typography and spacing match.
This was observed in the renewal-engine consumer with installed dbx-tools 0.9.214.

The branding bridge maps font families and identity colors. BrandContext has no
shared body/title/caption scale, line heights, weights, spacing or control-density
contract. Mastra's markdown and suggestion components select their own Tailwind
sizes and paragraph spacing. A shared font-family alone therefore produces visibly
different application and chat text. Global host control resets can also override
layered utilities: the consumer's unlayered `button { font: inherit }` made chat
suggestion buttons 16px while the planner's controls were 12px. The rendered chat
paragraph line height was 28px while planner labels used 19.2px.

The default chat empty state has a fixed icon, title and explanation. ChatView
does not expose a way to omit or replace that block. Embedded assistants need to
align a minimal header with their host application's toolbar, without an extra
logo and subtitle or a large standalone-chat welcome treatment.

## Owners and existing extension points

- `packages/js/shared/core`: BrandContext schema.
- `packages/js/ui/appkit/src/branding`: brand CSS bridge and BrandProvider.
- `packages/js/ui/mastra/src/react`: ChatView, ChatTranscript, AssistantMarkdown,
  suggestion pills and persistent assistant layout.
- Existing consumers can style the public className and data-slot hooks. Retain
  these; avoid creating a second theme provider or copying chat components.

## Requested behavior

1. Extend the existing shared branding contract with optional semantic typography
   and density values, defaulting to current behavior. Include body, title,
   caption, line height, weight, control height and section spacing. Resolve and
   validate them in the existing owner and publish CSS custom properties through
   its existing bridge.
2. Make chat prose, headings, suggestions, tables, composer and tool summaries
   consume those semantic tokens. Preserve monospaced code and the 16px minimum
   for mobile text entry where needed to prevent iOS focus zoom.
3. Offer public empty-state and header configuration/slots so a host can render
   only its title and close action, omit the welcome block and set a shared
   toolbar height. Apply this through native ChatView/MastraAssistant APIs.
4. Document import order and cascade behavior, including host control resets,
   without requiring consumers to target internal utility-class combinations.
5. Apply the same typography contract to generated chart titles, axis labels and
   legends. The live chart theme currently resolves chrome colors but leaves
   typography in the server-produced ECharts option. Long default titles clip in
   a narrow assistant. Make chart titles fit their container through wrapping or
   responsive truncation with the full title available accessibly.
6. Allow an optional semantic chart palette through the same configuration. A
   host may use distinct baseline, expected and range colors; the current chart
   cycle starts with primary/accent and then adds unrelated categorical colors.
   Preserve the existing categorical defaults when semantic colors are absent.

## Acceptance criteria

- A host application and docked assistant use one branding configuration and
  match body/title font family, size, weight and line height in computed styles.
- Their headers align without duplicated logo or subtitle markup.
- A compact embedded chat can omit the default welcome content through a public
  option while keeping suggestions, keyboard navigation and message streaming.
- The compact configuration works with inline graphs, tables and tool activity,
  and under a host stylesheet with a control font reset.
- Light/dark contrast, narrow screens and iOS text entry remain usable. Existing
  consumers retain their current appearance when no typography/density values
  are supplied.

The renewal-engine consumer currently uses scoped CSS tokens as the styling
integration. Replace that consumer styling with the owning API when available.
