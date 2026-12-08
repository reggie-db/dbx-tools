---
name: presentation-design
description: Design and refine editable presentation slides with native layouts, semantic brand tokens, explicit surface pairings, typography, charts and reusable components. Use for deck composition and presentation brand changes, not app screens or branding generation alone.
---

# Presentation design

## Choose the structure first

- Read the existing deck, its brand and adjacent slides before introducing a new visual language. Choose the native layout or saved component that fits the message: a comparison needs aligned counterparts, a sequence needs explicit order, and a decision needs the decision and supporting evidence.
- Give each slide one principal message and a clear reading order. Prefer a specific sentence-case title over a topic label when the source supports a conclusion. Keep body copy readable at presentation scale; remove repetition before reducing type.
- Use the deck's grid, measures, spacing and type scale. Keep rows, baselines, chart labels and recurring metadata aligned. Use a native layout when it expresses the idea; freeform positioning is appropriate for a composition the layout cannot express, not a reason to abandon the shared grid.
- Keep native text, tables, chart data, diagrams and shapes editable. Do not flatten a slide to an image to conceal layout problems. If an HTML escape is genuinely required, record what native capability is missing and verify its export behavior.

## Keep identity separate from composition

- The portable brand owns verified colors, font stacks, artwork, voice and links. Its presentation extension owns supported presentation-only role bindings and surface pairings. A template owns composition and editable objects. Do not maintain a second brand schema or hard-code the source company's colors into every object.
- Resolve semantic intent such as canvas, foreground, accent and chart series through the selected brand. Repeated brand swaps should preserve that intent instead of remapping previously resolved hex values.
- A surface needs an explicit foreground and separator pairing. Do not choose text colors independently for each panel. Use a verified pairing with adequate contrast at the actual text size; an intentional large accent panel does not exempt small labels from contrast checks.
- Respect approved bold editorial surfaces when they belong to the selected template. Do not impose an accent-only rule on a layout designed around a large brand-color panel. Conversely, do not spread a layout-specific exception across the whole deck.
- Keep source logos, product icons and product diagrams intact. Replace only the identity assets that belong to the company being changed. Preserve aspect ratio, clear space and alignment; never stretch or recolor source artwork.

## Typography and data

- Use the selected brand's body, display and code roles. A separate display family is optional; fall back to the brand's body stack when it is absent. Resolve the requested family against the renderer's available font catalog and export assets.
- Do not silently substitute an unavailable family. Use the supported explicit substitution policy or report the missing font. After a font change, measure the existing frames again; different metrics are not an automatic reflow engine.
- Preserve native emphasis, italic runs, hierarchy and meaningful number formatting. Keep compact metadata subordinate without making it illegible. Prefer fewer words and larger, intentional line breaks to shrinking a dense paragraph.
- Keep chart values and units unchanged during style work. Give categories distinct, ordered semantic colors, label the important values and state the time period or denominator. Do not add a chart where a short table or sentence communicates the evidence better.
- For a company swap, distinguish company identity from the products shown in an architecture. Replacing a customer's logo is not permission to rename a platform product or invent a new business claim.

## Reuse and review

- Inspect existing component snapshots before inserting them. Resolve their referenced assets through supported template or slide import actions, give copied blocks collision-free ids, and move related objects as a unit without losing internal alignment.
- Refresh a saved template or component snapshot only intentionally, from a known source revision. Editing one deck must not silently update every future deck.
- After a coherent edit batch, use native validation and renders to check bounds, text overflow, collisions, rule crossings, contrast, correct fonts and missing artwork. Inspect both supported appearances and the requested export.
- Review by lens: composition, identity consistency, copy, factual accuracy, completeness, then art direction. Report concrete findings tied to slide and block ids, with evidence and a proposed correction. Keep known limitations explicit rather than hiding them by flattening or shrinking the slide.
