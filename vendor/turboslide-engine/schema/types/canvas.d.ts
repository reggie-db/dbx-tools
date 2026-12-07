import type { Block } from './blocks.ts';
import type { ContentSlide, DeckGuides, GrammarRecord, LayoutId, Slide, SlideKind } from './deck.ts';
import type { ResizeKind } from './geometry.ts';
import type { BlockId } from './ids.ts';
import type { Position } from './position.ts';
import type { Box } from './render.ts';
/** The group tag the plate box and the plate's blocks share after a picture kind converts (1.2). */
export declare const CANVAS_GROUP = "plate";
/** The plate's padding, the kinds' `padding: 22px 26px 20px` (block-css.ts `.opener-plate`). */
export declare const PLATE_PADDING: {
    readonly top: 22;
    readonly right: 26;
    readonly bottom: 20;
    readonly left: 26;
};
/** The box the picture object takes: the whole sheet (the kinds draw the photograph at inset -57). */
export declare const PICTURE_POS: Position;
/**
 * What the measurer reads from one rendered slide, in sheet pixels relative to the 1600 by 900
 * stage, rounded to integers (SPEC-2 1.3): `blocks[id]` for every `[data-block]` (a positioned
 * block through its `.free[data-free]` wrapper), `picture` for the kinds' `img.opener-img` or
 * `img.mood-img`, `plate` for `[data-slot="plate"]`, `mark` for the title's `svg[data-raster="mark"]`
 * under `.left-mid` or the closing's `svg.mark` inside the plate, and `prompted`, the ids whose box
 * came from a prompt (the element holds the `.prompt` child), so an empty placeholder converts at
 * the box the stage draws and never under one line box (0.97).
 */
export type CanvasBoxes = {
    blocks: Record<string, Box>;
    picture?: Box;
    plate?: Box;
    mark?: Box;
    prompted: BlockId[];
};
export type ToCanvasResult = {
    slide: ContentSlide;
    record: GrammarRecord;
    /** blocks without a measured box, stacked from the content origin (the round one rule) */
    unplaced: BlockId[];
};
/** The ids a kind's conversion creates (1.2); `canvas.test.ts` asserts they are free per kind. */
export declare const CONVERSION_IDS: Readonly<Record<SlideKind, ReadonlyArray<BlockId>>>;
/**
 * One line box of a text block at the grammar's size (the ladder's size times its line height):
 * the height a prompted placeholder keeps at least, so `positionObjectSchema` (h positive) accepts
 * the fresh Title slide's first drag and the box holds one line of typing (0.97).
 */
export declare function minLineBox(block: Block): number;
/**
 * A slide as a canvas (SPEC-2 1.2): a content slide on the freeform layout whose `main` slot holds
 * every object with `pos` from the measured boxes, `template` naming the layout the slide came
 * from and `grammar` recording what it was. Null for a slide that is a canvas already.
 */
export declare function toCanvas(slide: Slide, boxes: CanvasBoxes): ToCanvasResult | null;
export type FromCanvasResult = {
    lossless: true;
    slide: Slide;
} | {
    /** the objects moved or changed: the content refiled by geometry, a fixed kind named for Apply layout */
    lossless: false;
    slide: ContentSlide;
    layout: LayoutId;
    reason: string;
};
/** The record a canvas slide carries: `grammar`, or the editor depth round's `ext.grammar` read once (0.99). */
export declare function grammarRecordOf(slide: Slide): GrammarRecord | null;
/**
 * The kind a slide answers to under the rules that find the cover, a section header or a
 * statement by kind: its own kind, or for a canvas the kind its grammar record says it was made
 * from (`toCanvas` keeps it; the legacy `ext.grammar` record reads as content). A cover whose
 * title wrapped is a canvas with `kind` content and `grammar.kind` title (the placeholder shrink's
 * converting write, docs/archive/rounds/POLISH.md 2.3 item 21), and New slide's Title and body rule and the
 * counter's Skip title slides read it here and not through `kind`, the way the reducer's
 * `deckTitleSource` reads the deck's title (VERIFICATION.md "Polish round, pass 2" finding 1).
 * A content slide on a grammar layout answers its own kind whatever record it carries: Apply
 * layout re-flowed it and it counts and inherits like any other.
 */
export declare function slideKindOf(slide: Slide): Slide['kind'];
/** True while every object sits where the conversion put it and the object set is the recorded set. */
export declare function canvasUnmoved(slide: ContentSlide, record: GrammarRecord): boolean;
/**
 * A canvas slide back as the slide it was (1.2, the round one `toGrammar` extended to the kinds).
 * Lossless while nothing moved: the recorded kind with its fields and its blocks stripped of
 * `pos`. Otherwise the content is refiled by geometry into the recorded layout (a content source)
 * or a stack, and `layout` names what Apply layout re-flows a fixed kind into. Null for a slide
 * that is not a canvas or carries no record.
 */
export declare function fromCanvas(slide: Slide): FromCanvasResult | null;
export type GuideAxis = 'x' | 'y';
export type GuidesInput = {
    add?: {
        axis: GuideAxis;
        at: number;
    }[];
    remove?: {
        axis: GuideAxis;
        at: number;
    }[];
    move?: {
        axis: GuideAxis;
        from: number;
        to: number;
    }[];
    set?: DeckGuides;
    clear?: true;
};
/** A guide list sorted, deduplicated and clamped inside the sheet, rounded to the pixel. */
export declare function normalizeGuideList(values: ReadonlyArray<number>, axis: GuideAxis): number[];
/**
 * The deck's guides after one `deck.guides` call (2.10): `set` replaces, `clear` removes, `add`,
 * `remove` and `move` edit the lists; the result is sorted, deduplicated and inside the sheet, and
 * an empty result is undefined so the field leaves the manifest.
 */
export declare function applyGuides(current: DeckGuides | undefined, input: GuidesInput): DeckGuides | undefined;
/** The centre lines a new guide lands on (Google puts a new guide at the slide centre, R05 C7). */
export declare const GUIDE_CENTRE: Readonly<Record<GuideAxis, number>>;
export type { ResizeBox, ResizeHandle, ResizeKind, ResizeModifiers, ResizeOptions, ResizeSnap, } from './geometry.ts';
export { ASPECT_LOCKED_KINDS, RESIZE_HANDLES, RESIZE_MIN_SIZE, locksAspect, resizeBox, rotateVector, rotatedBoxCorners, round64, } from './geometry.ts';
/** The resize kind of a block: `plate` for the plate box of a converted picture kind, else its type. */
export declare function resizeKindOf(block: Pick<Block, 'type' | 'pos'> | undefined): ResizeKind | undefined;
