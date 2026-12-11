---
id: doc-109
title: Existing reusable reference design
type: other
created_date: '2026-12-11T22:44:22Z'
updated_date: '2026-12-11T22:48:01Z'
---
---
source_id: northstar-reference
title: Northstar editable deck and reusable editorial pack
author_or_publisher: User-supplied local reference artifacts
source_type: observation
evidence_level: primary
independence_group: northstar-reference
url_or_path: /Users/reggie.pierce/Projects/scratch/Turboslide/decks/databricks-northstar
published_or_updated: 2026-12-07
accessed: 2026-12-09
credibility_score: 5
recency_score: 5
relevance_score: 5
---

# Existing reusable reference design

## Score rationale
Direct native deck objects and saved receipts identify composition and prior programmatic checks. The user identified this as a desired design reference. No new rendering or visual review was performed; reference AGENTS.md reserves visual review for the user.

## Key evidence
- Reference revision 420 has 24 freeform slides, 876 editable native blocks: 570 text, 161 rules, 86 boxes, 32 pictures, 26 shapes and one chart. No HTML or flattened full-slide screenshot blocks. Twenty oat-background slides and four navy slides use DM Sans and DM Mono. Deck manifest SHA-256 `fe053831449837ccd476a582c4b86a3e0f3c31fed52e0c7ae8d38c940b6b2f5f`.
- Existing reusable owner is `/Users/reggie.pierce/Projects/scratch/turboslide-assets/databricks-theme-pack/` with `theme.json`, `brand.json`, `components.json`, `assets.json`, documentation and saved verification. A 24-slide `databricks-editorial` local native template exists under the supplied scratch checkout's `decks/templates/`.
- Pack README describes native `template.list`, `template.slides`, template-based create, and `slide.import`. The skill should discover what the actual connected service provides, not assume a local scratch template is deployed.
- Fourteen origin-normalized components cover cover, header/footer/brand lockup, metrics/allocation rows, workstream/action tables, architecture, delivery plan and split closer. They include native blocks, editable pointers, required asset IDs and token bindings. Preserve relative alignment and import referenced assets natively.
- `theme.json` separates layout geometry from brand identity: 1600x900 canvas, typical 80 margins and 24 gutter, title/body/footer scale with intentional display exceptions. Visible word count varies by recipe; these observations are not universal fixed density limits.
- `brand.json#/extensions/presentation` defines semantic palette/surface pairings, typography, evidence and authoring rules. Bold Databricks Lava editorial panels and white copy are explicit brand/layout-specific exceptions, not universal airline-brand rules. Keep original logos and product artwork bytes, aspect ratio and identity; no arbitrary recoloring or invented tints.
- `presentation-branding/{README.md,brand.mjs,swap.mjs}` is an existing local bridge/reference, correcting the earlier narrower finding of no production bridge. An American Airlines output receipt records a prior 24-slide/876-block swap into `american-airlines-data-ai` revision 36. This is historical local evidence, not current plugin support or a live test.
- Reference version drift: README/theme advertise 1.3.0 while component/deck metadata and receipt identify 1.2.3. Reconcile package compatibility before promotion. The scratch swap runner also enables anyone-with-link editing; that sharing behavior must not be copied into an authoring skill or production integration.
- Saved `verification.json` reports 876 renderer checks with empty fit/collision/contrast/color findings and `browserDriven:false`, `visualReview:Reserved for user`. These are stored programmatic results, not current visual approval.

## Claim effects
Refutes the idea that a fresh layout/template engine or new scratch brand adapter must be invented. Supports packaging existing methods as skills and promoting narrow owner capabilities only after compatibility and content review.

## Limitations
Local scratch artifacts are not published production APIs, and reference imagery/fonts/customer content are not presumed redistributable. User-controlled visual review is distinct from programmatic validation. Prior receipts and code may be stale relative to current service contracts.

## Follow-up
Promote supported generic recipes/semantic-brand projection in the appropriate owner; audit licensing and remove customer-specific content/sharing defaults; pin versions and validate actual-service availability.
