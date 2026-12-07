export type RuleLayer = 'static' | 'rendered' | 'both';
export type RuleSeverity = 1 | 2 | 3;
export type FindingKind = 'defect' | 'diagram' | 'polish' | 'copy' | 'accuracy';
export type Rule = {
    id: RuleId;
    layer: RuleLayer;
    severity: RuleSeverity;
    kind: FindingKind;
    check: string;
    /** true when the finding carries mechanical `fix` mutations */
    fix: boolean;
    source: string;
};
export declare const RULE_IDS: readonly ['sheet/overflow', 'sheet/rail-touch', 'sheet/thumb-legible', 'type/floor-15', 'type/svg-label-min', 'type/weight-cap', 'type/face', 'type/sizes-ladder', 'type/ladder', 'text/overflow', 'color/tokens-only', 'color/semantic-icons-only', 'color/off-palette', 'icon/placement', 'icon/known', 'rows/two-lines', 'rows/key-snap', 'dia/label-clearance', 'dia/stroke-grammar', 'dia/fit-slot', 'dia/half-pixel', 'asset/twin-or-border', 'asset/credit-on-plate', 'asset/license-missing', 'asset/stretched', 'picture/plate-clear', 'picture/blank-twin', 'picture/mood-placement', 'opener/sentence-lists-section', 'lines/law', 'copy/heading-period', 'copy/sentence-case', 'copy/token-first', 'copy/heading-is-name', 'copy/no-em-dash', 'copy/no-exclamation', 'copy/no-eyebrow', 'copy/full-sentence-caption', 'copy/contrast-pair', 'copy/metaphor-candidate', 'copy/empty-placeholder', 'table/size', 'chart/size', 'contrast/both-themes', 'layout/empty-half', 'layout/pair-gaps', 'layout/columns-aligned', 'layout/freeform', 'freeform/overlap', 'freeform/off-sheet', 'scales/marker-equals-value', 'escape/html-block', 'html/sanitize', 'export/non-native', 'numbers/contradiction', 'count/hard-coded'];
export type RuleId = (typeof RULE_IDS)[number];
export declare const RULES: Readonly<Record<RuleId, Rule>>;
export declare function isRuleId(value: string): value is RuleId;
/** Rules in table order, for the generated docs. */
export declare function rulesInOrder(): Rule[];
/** The rules a layer runs: `rendered` includes the rules of both layers. */
export declare function ruleIdsOfLayer(layer: 'static' | 'rendered'): RuleId[];
/**
 * The measured limits of the rendered rules (SPEC 7.7; MILESTONES M3 item 5), one source for the
 * checks in @turboslide/lint and for the numbers the rule table quotes. Distances are sheet pixels
 * at scale 1; fractions are of an area or of an aspect ratio.
 */
export declare const RENDERED_LIMITS: {
    /** sheet/rail-touch: a text box closer than this to a rail or rule (DECK-GRAMMAR.md:15). */
    readonly railTouchPx: 8;
    /** type/floor-15 (DECK-GRAMMAR.md:21). */
    readonly floorPx: 15;
    /** type/svg-label-min (head:157-160). */
    readonly svgLabelMinPx: 18;
    /** type/weight-cap (DECK-GRAMMAR.md:20). */
    readonly weightCap: 500;
    /** dia/label-clearance: a label box this close to a stroke (DECK-GRAMMAR.md:45). */
    readonly labelClearancePx: 12;
    /** lines/law: two parallel 1 px lines this close, edge to edge, are one seam drawn twice. */
    readonly doubledLinePx: 4;
    /** lines/law: the shortest uniform 1 px run that counts as a drawn line. */
    readonly lineMinRunPx: 48;
    /** lines/law: the per-channel distance within which a line color matches a role. */
    readonly lineColorTolerance: 10;
    /** contrast/both-themes: WCAG ratios; the lower floor applies from contrastLargePx up. */
    readonly contrastMin: 4.5;
    readonly contrastLargeMin: 3;
    readonly contrastLargePx: 26;
    /** layout/empty-half: ink coverage of one column under the first while the other exceeds the second. */
    readonly emptyHalfMaxFraction: 0.02;
    readonly fullHalfMinFraction: 0.1;
    /** layout/pair-gaps: the spread of the gaps in a figure grid. */
    readonly pairGapPx: 2;
    /** layout/columns-aligned: the difference of the tops of side-by-side rows blocks. */
    readonly columnsAlignedPx: 1;
    /** asset/stretched: the relative deviation of the drawn aspect from the file's, and its pixel floor. */
    readonly stretchedFraction: 0.02;
    readonly stretchedMinPx: 2;
    /** sheet/thumb-legible: the grid's smallest scale (report 03 section 1) and the size legible at it. */
    readonly thumbScale: 0.14;
    readonly thumbMinPx: 2;
};
export type RenderedLimits = typeof RENDERED_LIMITS;
