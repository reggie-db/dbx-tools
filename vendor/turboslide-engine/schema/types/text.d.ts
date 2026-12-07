import { z } from 'zod';
import type { Color } from './color.ts';
import type { SlideId } from './ids.ts';
export type Text = string;
/**
 * The marks a run carries beyond the display run and the link (SPEC-2 7.2): `sup` and `sub` are
 * exclusive, `color` is the text colour and `hl` the highlight, each a palette token or a hex.
 */
export type RunMarks = {
    i?: true;
    u?: true;
    s?: true;
    sup?: true;
    sub?: true;
    color?: Color;
    hl?: Color;
    /**
     * the run's own font size in px (the polish round, docs/archive/rounds/POLISH.md 2.3 item 16): a size set on a
     * selected word, as Google keeps it, serialized as `z:36` in the mark list; the block's
     * typography size stays the box's
     */
    size?: number;
};
/** parseText(text): Run[]; serializeRuns(runs): Text. A gt run always has t === 'GT'. */
export type Run = RunMarks & {
    t: string;
    b?: true;
    gt?: true;
    link?: string;
};
/** The boolean marks in canonical order (SPEC-2 7.2). */
export declare const MARK_FLAGS: readonly ['i', 'u', 's', 'sup', 'sub'];
export type MarkFlag = (typeof MARK_FLAGS)[number];
/** No line breaks in a Text; panel.code is a plain string and is not a Text (SPEC 4.2). */
export declare const textSchema: z.ZodString;
/**
 * A Text that may hold paragraph breaks: `\n` separates paragraphs, `\r` is refused. The catalog
 * names the pointers that take it (gslides-parity SPEC 7.4); every other Text keeps the one line
 * rule of textSchema.
 */
export declare const multilineTextSchema: z.ZodString;
/** The paragraphs of a Text: the string split on `\n`; a one line Text is one paragraph. */
export declare function splitParagraphs(text: Text): string[];
/** The runs of every paragraph, in order (the renderer draws one paragraph per entry). */
export declare function parseParagraphs(text: Text): Run[][];
export declare const SLIDE_LINK_KEYWORDS: readonly ['next', 'previous', 'first', 'last'];
export type SlideLinkKeyword = (typeof SLIDE_LINK_KEYWORDS)[number];
/** The target of a slide link: a slide id, or one of the four positions. */
export type SlideLinkTarget = {
    slide: string | SlideLinkKeyword;
};
/**
 * Reads a link URL as a slide link: `#s/<slideId>` names a slide, `#next`, `#previous`, `#first`
 * and `#last` a position among the deck's slides; null for any other URL.
 */
export declare function slideLinkTarget(url: string): SlideLinkTarget | null;
/** The link URL for a slide link target: `#s/<slideId>` or `#<keyword>`. */
export declare function slideLinkUrl(target: SlideLinkTarget): string;
/**
 * A link on a whole object (gslides-parity SPEC 7.2.7): a URL, or a slide by id or by position.
 * Active in present mode, the view route and the standalone build; inert on the editor stage.
 * Allowed on pictures, shapes, boxes, text boxes, icons and the other non-text blocks; a grammar
 * text block links through a run link in its Text instead (validate.ts LINK_REFUSED_BLOCK_TYPES).
 */
export type BlockLink = string | {
    slide: SlideId | SlideLinkKeyword;
};
/**
 * A URL, or `{ slide }` naming a slide id or one of next, previous, first, last. The URL form
 * takes https, http, mailto, tel and the slide link forms only (gslides-parity SPEC-3 8.4).
 */
export declare const blockLinkSchema: z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
    slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
        first: "first";
        last: "last";
        next: "next";
        previous: "previous";
    }>]>;
}, z.core.$strict>]>;
/** The optional `link` field every block schema carries, with its inspector annotation. */
export declare const blockLinkField: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
    slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
        first: "first";
        last: "last";
        next: "next";
        previous: "previous";
    }>]>;
}, z.core.$strict>]>>;
/** The slide a block link points at, as a slide link target; null for a URL or no link. */
export declare function blockLinkSlide(link: BlockLink | undefined): SlideLinkTarget | null;
/** The slide ids and keywords every run link of a Text points at, in order. */
export declare function slideLinksOf(text: Text): SlideLinkTarget[];
/**
 * Reads a `{marks}` list into marks, or null when a token is not a mark (the brackets then stay
 * literal). `sup` beside `sub` keeps the first and drops the second (SPEC-2 7.2); markConflicts
 * reports it.
 */
export declare function parseMarks(list: string): RunMarks | null;
/** The bounds of a run's own size (item 16): the type ladder's ends with room for a typed value. */
export declare const MIN_RUN_SIZE = 6;
export declare const MAX_RUN_SIZE = 200;
/** The marks of a run or flag set in canonical order, as the `{…}` list without the braces. */
export declare function serializeMarks(marks: RunMarks): string;
/** The marks of a run, without its text, display and link flags. */
export declare function runMarks(run: Run): RunMarks;
/** Merges adjacent runs with identical flags; gt runs stay separate. */
export declare function mergeRuns(runs: ReadonlyArray<Run>): Run[];
/** Parses the markup into runs. Unclosed `*` and `[` are literal characters. */
export declare function parseText(text: Text): Run[];
/**
 * The `{…}` lists of a Text that name both sup and sub (SPEC-2 7.2): the parser keeps the first
 * and drops the second, and the validator notes it at severity 1. The pointer is the offset of
 * the list in the markup string.
 */
export declare function markConflicts(text: Text): {
    at: number;
    list: string;
}[];
/**
 * The canonical string for a run list: bold runs grouped in one `*…*` (the display run stays
 * outside a mark span, SPEC-2 7.2), every marked or linked run as one bracket, escapes applied.
 */
export declare function serializeRuns(runs: ReadonlyArray<Run>): Text;
/**
 * parse then serialize: the form the validator stores so escapes are canonical (SPEC 4.4). Runs
 * per paragraph, so a paragraph break never joins two paragraphs' markup (gslides-parity SPEC 7.4).
 * HR-RT#16 (RUST-7): one bounded memo keyed by the input string serves the validator and the
 * reducer, so a Text that did not change is parsed once, not on every validation.
 */
export declare function canonicalText(text: Text): Text;
/** How many Texts `canonicalText` parsed in this process, for the memo's call count test. */
export declare function canonicalTextParses(): number;
/** The visible characters with markup removed; what the copy rules read. */
export declare function plainText(text: Text): string;
/**
 * A run of one paragraph with its plain text offsets in the whole Text, where the `\n` between
 * two paragraphs counts as one character (SPEC-2 3, text.style: "in the plain text of the Text").
 */
export type PlacedRun = {
    paragraph: number;
    run: Run;
    start: number;
    end: number;
};
/** Every run of every paragraph with its plain offsets. */
export declare function placeRuns(text: Text): PlacedRun[];
/** The length of the plain text with one character per paragraph break. */
export declare function plainLength(text: Text): number;
/** What text.style writes: true sets a mark, false clears it, null clears a colour (SPEC-2 3). */
export type MarkEdit = {
    i?: boolean;
    u?: boolean;
    s?: boolean;
    sup?: boolean;
    sub?: boolean;
    color?: Color | null;
    highlight?: Color | null;
    /** the run's own size in px; null clears it (item 16) */
    size?: number | null;
};
/** The runs over a plain text range with the marks applied; the rest of the Text is unchanged. */
export declare function styleRange(text: Text, range: readonly [number, number], edit: MarkEdit): Text;
/** The marks every run of the range carries (the toolbar's pressed state); empty when the range is empty. */
export declare function marksOfRange(text: Text, range: readonly [number, number]): RunMarks;
export declare const CASE_MODES: readonly ['lower', 'upper', 'title'];
export type CaseMode = (typeof CASE_MODES)[number];
/**
 * Title Case as Google writes it: the first letter of every word up, the rest down. `before` is
 * the character that precedes `text` in its paragraph (the empty string at the paragraph start),
 * so a run that starts inside a word (a mark boundary, a concurrent splice) does not capitalize
 * mid word: the result depends on the characters alone, never on where the runs are cut, which
 * is what the multiplayer transform relies on (gslides-parity SPEC-3 3.4).
 */
export declare function titleCase(text: string, before?: string): string;
/** The characters of the range rewritten in a case, marks and links kept (SPEC-2 0.19, 2.2.14). */
export declare function caseRange(text: Text, range: readonly [number, number], mode: CaseMode): Text;
/**
 * A string inserted at a plain text offset as a plain run (the special characters picker,
 * SPEC-2 2.2.15); it takes the marks of the run it lands inside, as a caret does. A `\n` in the
 * string starts a new paragraph.
 */
export declare function insertAt(text: Text, at: number, insert: string): Text;
/**
 * Every flag a run carries but its characters: the marks, the display run and the link. What
 * text.mark's `set` writes and its `clear` removes; `gt` is derived from the characters and is
 * not a flag. The display run and the link are here so the inverse of a splice that removed a
 * bold word or a link restores it exactly (SPEC-3 3.1 names RunMarks; b1.md records the widening).
 */
export type RunFlags = RunMarks & {
    b?: true;
    link?: string;
};
/** The keys of RunFlags in canonical order; what text.mark's `clear` names. */
export declare const RUN_FLAG_KEYS: readonly ["i", "u", "s", "sup", "sub", "color", "hl", "size", "b", "link"];
export type RunFlagKey = (typeof RUN_FLAG_KEYS)[number];
export declare const runFlagsSchema: z.ZodObject<{
    i: z.ZodOptional<z.ZodLiteral<true>>;
    u: z.ZodOptional<z.ZodLiteral<true>>;
    s: z.ZodOptional<z.ZodLiteral<true>>;
    sup: z.ZodOptional<z.ZodLiteral<true>>;
    sub: z.ZodOptional<z.ZodLiteral<true>>;
    color: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
        accent: "accent";
        amber: "amber";
        blue: "blue";
        edge: "edge";
        green: "green";
        hair: "hair";
        "hair-soft": "hair-soft";
        ink: "ink";
        "ink-2": "ink-2";
        paper: "paper";
        plate: "plate";
        red: "red";
        titanium: "titanium";
    }>, z.ZodTemplateLiteral<`#${string}`>]>>;
    hl: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
        accent: "accent";
        amber: "amber";
        blue: "blue";
        edge: "edge";
        green: "green";
        hair: "hair";
        "hair-soft": "hair-soft";
        ink: "ink";
        "ink-2": "ink-2";
        paper: "paper";
        plate: "plate";
        red: "red";
        titanium: "titanium";
    }>, z.ZodTemplateLiteral<`#${string}`>]>>;
    size: z.ZodOptional<z.ZodNumber>;
    b: z.ZodOptional<z.ZodLiteral<true>>;
    link: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
/** What text.mark's `marks` kind carries: flags to set and flag keys to clear. */
export type FlagEdit = {
    set?: RunFlags;
    clear?: ReadonlyArray<RunFlagKey>;
};
/** A flag edit over a plain text range, what flagDiffs returns. */
export type FlagEditRange = FlagEdit & {
    range: [number, number];
};
/** The flags of a run. */
export declare function runFlags(run: Run): RunFlags;
export declare function sameRunFlags(a: RunFlags, b: RunFlags): boolean;
/** The plain text of a Text with one `\n` per paragraph break: the string plain offsets index. */
export declare function plainOf(text: Text): string;
/**
 * What text.splice writes (SPEC-3 3.1): `remove` plain characters at `at` leave and `insert`
 * lands in their place. A pure insertion takes the flags of the run it continues (the run that
 * ends at the offset, else the one that starts there, the rule of insertAt); a replacement takes
 * the flags of the first character it replaces, as typing over a selection does in an editor, so
 * retyping a bold word keeps it bold; when the removed range covers the whole linked span that
 * character sits in, the letters drop the link (the editable's anchor leaves with its last
 * character, so the document and the editor agree; Google's rule too: typing over a selected
 * link replaces the link). A break inside the removed range joins its two paragraphs and a `\n`
 * in the insertion starts one. Throws RangeError outside the text. The result is canonical.
 */
export declare function spliceText(text: Text, at: number, remove: number, insert: string, flags?: RunFlags): Text;
/**
 * What text.mark's `marks` kind writes: the flags set and cleared on every run of a plain text
 * range, the rest of the Text unchanged. sup and sub stay exclusive; a gt run is never split, so
 * a range that cuts through one marks the whole run.
 */
export declare function markRange(text: Text, range: readonly [number, number], edit: FlagEdit): Text;
/**
 * The flag edits that turn the runs of `from` into the runs of `to` over a plain range, for two
 * Texts whose plain characters agree there: one edit per maximal segment whose flags differ,
 * with `set` for every flag `to` carries and `from` does not (or carries with another value) and
 * `clear` for every flag only `from` carries. Empty when the flags agree. The reducer builds the
 * exact inverse of a splice and of a mark from it.
 */
export declare function flagDiffs(from: Text, to: Text, range: readonly [number, number]): FlagEditRange[];
/** The URL schemes a run link or a block link may carry, beside the slide link forms. */
export declare const LINK_SCHEMES: readonly ['https:', 'http:', 'mailto:', 'tel:'];
/**
 * True for a link a Text or a block may carry: https, http, mailto, tel, or a slide link
 * (`#s/<id>`, `#next`, `#previous`, `#first`, `#last`). Everything else (javascript:, data:, vbscript:,
 * a relative path, an entity encoded scheme) is refused by the schema and the validator.
 */
export declare function isAllowedLink(url: string): boolean;
/** The refused run links of a Text, in order, for the validator's issue per link. */
export declare function refusedLinksOf(text: Text): string[];
/** Google's bullet glyph presets, each three code points that cycle from level 4 (SPEC-2 0.58). */
export declare const BULLET_PRESETS: readonly ['disc-circle-square', 'diamondx-arrow3d-square', 'checkbox', 'arrow-diamond-disc', 'star-circle-square', 'arrow3d-circle-square', 'lefttriangle-diamond-disc', 'diamondx-hollowdiamond-square', 'diamond-circle-square'];
export type BulletPreset = (typeof BULLET_PRESETS)[number];
/** Google's numbering presets, each three numeral forms that cycle from level 4. */
export declare const NUMBER_PRESETS: readonly ['digit-alpha-roman', 'digit-alpha-roman-parens', 'digit-nested', 'upperalpha-alpha-roman', 'upperroman-upperalpha-digit', 'zerodigit-alpha-roman'];
export type NumberPreset = (typeof NUMBER_PRESETS)[number];
export declare const LIST_MARKERS: readonly ['rule', 'bullet', 'number'];
export type ListMarker = (typeof LIST_MARKERS)[number];
/** List levels run 1 to 9 (SPEC-2 0.58). */
export declare const LIST_LEVEL_MAX = 9;
/** The glyph code points Google's presets use (R05 E3, the BulletGlyphPreset table). */
export declare const BULLET_GLYPHS: {
    readonly arrow: '➔';
    readonly arrow3d: '➢';
    readonly checkbox: '❏';
    readonly circle: '○';
    readonly diamond: '◆';
    readonly diamondx: '❖';
    readonly hollowdiamond: '◇';
    readonly disc: '●';
    readonly square: '■';
    readonly star: '★';
    readonly lefttriangle: '◄';
};
export type BulletGlyphName = keyof typeof BULLET_GLYPHS;
/** The three glyphs of a bullet preset, in level order; checkbox repeats its one glyph. */
export declare const BULLET_PRESET_GLYPHS: Readonly<Record<BulletPreset, readonly [BulletGlyphName, BulletGlyphName, BulletGlyphName]>>;
export type NumeralForm = 'digit' | 'zerodigit' | 'alpha' | 'upperalpha' | 'roman' | 'upperroman';
/** The three numeral forms of a numbering preset with their suffix, in level order. */
export declare const NUMBER_PRESET_FORMS: Readonly<Record<NumberPreset, {
    forms: readonly [NumeralForm, NumeralForm, NumeralForm];
    suffix: '.' | ')';
    nested?: true;
}>>;
/** The level a preset's third form covers, wrapping: level 4 draws level 1's form (SPEC-2 0.58). */
export declare function presetSlot(level: number): 0 | 1 | 2;
/** The bullet glyph of a preset at a level. */
export declare function bulletGlyph(preset: BulletPreset, level?: number): string;
/** One numeral in a form: 3 is "3", "03", "c", "C", "iii" or "III". */
export declare function numeral(form: NumeralForm, n: number): string;
/**
 * The numeral a numbered item shows (SPEC-2 2.2.12): the preset's form for the level with its
 * suffix; the nested preset writes the counters of every level ("1.2.1."). `counters` are the
 * one based positions at levels 1 to `level`.
 */
export declare function listNumeral(preset: NumberPreset, level: number, counters: readonly number[]): string;
/**
 * The numerals of a whole numbered list, one per item, from the items' levels: a level restarts
 * its count after a shallower item, as Google numbers nested lists.
 */
export declare function listNumerals(preset: NumberPreset, levels: ReadonlyArray<number>): string[];
/** The plain text glyph export.text writes per level: •, ◦, ▪ cycling (SPEC-2 3). */
export declare function textBullet(level?: number): string;
