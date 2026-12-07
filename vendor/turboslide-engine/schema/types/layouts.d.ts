import type { Asset, AssetRole } from './assets.ts';
import type { Block, TableBlock } from './blocks.ts';
import type { ContentSlide, Deck, LayoutId, LayoutType, Slide, SlideKind } from './deck.ts';
import type { IconName } from './icons.ts';
import type { SlideId } from './ids.ts';
export type { LayoutId } from './deck.ts';
export { LAYOUT_IDS } from './deck.ts';
export type LayoutEntry = {
    id: LayoutId;
    /** Google's name for the first eleven, the GT name after the rule */
    label: string;
    /** true for the first eleven */
    google: boolean;
    kind: SlideKind;
    layout?: LayoutType;
    /** one sentence: what the layout is for, in the grammar's terms (for agents and the docs) */
    doc: string;
    /**
     * The seller's sentence (docs/archive/rounds/PRODUCT.md section 2 rank 24; audit-seller 26): the layout's name,
     * a colon and what a person gets, in the words a seller reads ("your logo", never "your mark").
     * The layout plate's caption row shows it for the hovered or focused tile; `doc` keeps the
     * geometry for agents.
     */
    sentence: string;
    /** a sprite id from the theme sprite (icons.ts), not a chrome IconName */
    icon: IconName;
    /** the layout takes a background picture from the deck's starter set (opener, mood, closing) */
    needsPicture: boolean;
    /** The slide with empty Texts, or null when the deck has no asset the layout needs. */
    make: (id: SlideId, deck: Deck, sectionId: string) => Slide | null;
};
/** How many entries carry Google's names; the rule sits after them (SPEC 5.2). */
export declare const GOOGLE_LAYOUT_COUNT = 11;
/**
 * The label of the disclosure row after the first eleven layouts (docs/DESIGN.md 7.7): the
 * layouts after it are every theme's, so the row names no theme.
 */
export declare const LAYOUT_RULE_LABEL = "More layouts";
export declare const PROMPTS: {
    readonly title: 'Click to add title';
    readonly subtitle: 'Click to add subtitle';
    readonly number: 'Click to add a number';
    readonly caption: 'Add a caption';
    readonly text: 'Click to add text';
    readonly picture: 'Click to add a picture';
    readonly pictureFirst: 'Add a picture first';
};
export type PromptContext = {
    /**
     * The slide the Text sits on: its kind, its `template` when written, and its slots when the
     * caller has the whole slide (the renderer passes the kind and the template alone).
     */
    slide: Pick<Slide, 'kind'> & {
        template?: LayoutId | undefined;
        slots?: ContentSlide['slots'] | undefined;
    };
    /** the block the Text sits in; absent for a slide field (the title slide's heading and lead, the statement's big) */
    block?: Block;
    /** the JSON pointer of the Text inside the block or the slide */
    path: string;
};
/**
 * The prompt for an empty Text (SPEC 5.4): "Click to add title" for a heading at level h1, h2 or
 * title and for the opener, mood and closing headings; "Click to add subtitle" for the title
 * slide's lead and for the head paragraph beside the title of a two column head (Title, subtitle
 * and body, Tile grid, Detail grid, Status board; docs/archive/rounds/PRODUCT.md section 2 rank 2, so two boxes
 * on one slide never read the same); "Click to add a number" for the Big number heading; "Add a
 * caption" for an empty caption; "Click to add text" for everything else. The cover converted to
 * a canvas keeps its words: its lead is a paragraph with the `lead` role on the title template
 * (schema/canvas.ts `toCanvas`), and it prompts "Click to add subtitle" as the field did
 * (VERIFICATION.md "Polish round, pass 2" finding 1's mechanism, the prompt's site).
 */
export declare function promptFor(context: PromptContext): string;
/**
 * The id of the paragraph a layout's `make` puts beside the title (its `headRight` slot), or
 * undefined for a layout with a single head or no head; read once from the entries.
 */
export declare function subtitleParagraphId(layout: LayoutId): string | undefined;
/** The picture roles a layout takes its background from, in order of preference. */
export declare const PICTURE_ROLES: Readonly<Record<'opener' | 'mood' | 'closing', ReadonlyArray<AssetRole>>>;
/** The first asset with one of the roles, in order of preference, else any asset. */
export declare function pickAsset(deck: Deck, roles: ReadonlyArray<AssetRole>): Asset | undefined;
/**
 * The background picture a picture layout takes (SPEC 5.2): the section header and the caption
 * take an opener or a mood picture that is not the closing one; the closing takes the closing
 * picture first. A deck with none of the starter roles gets none, and the grid says
 * "Add a picture first".
 */
export declare function pickPicture(deck: Deck, kind: 'opener' | 'mood' | 'closing'): Asset | undefined;
/** True when the deck has a picture for the three picture layouts. */
export declare function hasStarterPicture(deck: Deck): boolean;
/**
 * True when the deck's theme carries the four GT pictures Section header, Caption and Closing
 * take (docs/DESIGN.md 7.7): General Translation alone.
 */
export declare function themeTakesPictures(deck: Pick<Deck, 'theme'>): boolean;
/** The 3 by 4 empty table with a header row of the Title and table layout. */
export declare function emptyLayoutTable(id?: string): TableBlock;
/**
 * The entries in the order of `LAYOUT_IDS`, which is the source of the ids (deck.ts): an entry
 * whose id the list does not carry yet is left out, so the two never disagree while an id lands
 * (the product round's `subtitle-body`, build/b3.md R1); every entry above joins the list once
 * its id does.
 */
export declare const LAYOUTS: ReadonlyArray<LayoutEntry>;
/** The entry for an id; a RangeError for an id outside the list. */
export declare function layoutEntry(id: string): LayoutEntry;
export declare function isLayoutId(value: string): value is LayoutId;
/** Google's eleven, then the GT layouts, as the grid shows them with the rule between. */
export declare function layoutGroups(): {
    google: LayoutEntry[];
    gt: LayoutEntry[];
};
/**
 * The first free slide id of the form `<layout>-<n>` (SPEC 5.3): `big-number-1`, `big-number-2`.
 * `taken` is every slide id of the deck.
 */
export declare function freeLayoutSlideId(layout: LayoutId, taken: ReadonlySet<string>): SlideId;
/**
 * The layout an existing slide is on (SPEC 5.6): its `template` when written; else the entry
 * whose `make` has the same kind, layout type and slot signature; else Title and body for a
 * content slide and the kind's own entry for the others. Nothing is written until New slide or
 * Apply layout runs.
 */
export declare function derivedLayout(slide: Slide): LayoutId;
