import type { Block, TableBlock } from './blocks.ts';
import type { Deck, Layout, LayoutId, Slide } from './deck.ts';
import type { AssetId, BlockId, SlideId } from './ids.ts';
import type { LayoutEntry } from './layouts.ts';
import type { Text } from './text.ts';
export type ApplyLayoutResult = {
    slide: Slide;
    /** the source blocks that had no place on the target (Title slide and Main point only) */
    dropped: BlockId[];
};
export type ApplyLayoutInput = {
    slide: Slide;
    layout: LayoutId;
    deck: Deck;
    /** the section the slide sits in; an opener target writes it as its sectionId */
    sectionId: string;
};
type Picture = {
    asset: AssetId;
    caption?: Text;
    from: BlockId;
};
type Extracted = {
    title?: Text;
    titleFrom?: BlockId;
    /** the body texts in reading order; `head` marks a subtitle (the title slide's lead, a two column head's paragraph beside the title) */
    body: {
        text: Text;
        from: BlockId;
        head?: boolean;
    }[];
    lists: Block[];
    tables: TableBlock[];
    pictures: Picture[];
    credit?: Text;
    creditFrom?: BlockId;
    rest: Block[];
};
/** The placeholders of the source layout nobody touched: their block ids, and whether the picture is still the starter. */
export type Untouched = {
    blocks: ReadonlySet<BlockId>;
    picture: boolean;
};
/**
 * The placeholders the source layout placed and nobody touched (docs/FOCUS.md section 5 rank 8;
 * SPEC 5.5): a block with the id and the content, position aside, of the same block in a fresh
 * make of the slide's own layout, and the background picture of a picture layout while it is
 * still the starter the layout took. Google moves what was typed and leaves the layout's own
 * furniture behind; before this rule an untouched Section header carried its starter picture into
 * Title and body as a figure and a Ruled statement list its four empty rows into Title and table
 * (audit-slides rows 59 to 64), and Title slide counted an empty paragraph as a block that did not
 * fit (rows 68 to 70). A slide whose layout needs a picture the deck lacks compares nothing here;
 * its empty text placeholders still leave through `isEmptyText`.
 */
export declare function untouchedPlaceholders(slide: Slide, deck: Deck, sectionId: string): Untouched;
/** Reads the source slide into the roles of SPEC 5.5; the untouched placeholders are not content. */
export declare function extractContent(slide: Slide, untouched?: Untouched): Extracted;
/**
 * Applies a layout to a slide (SPEC 5.5). Pure: the result is the slide to write with one
 * slide.replace, plus the ids of the source blocks that were dropped.
 */
export declare function applyLayout(input: ApplyLayoutInput): ApplyLayoutResult;
/** The entry an applied layout maps to, for callers that show the label ("Applied Main point"). */
export declare function appliedLabel(layout: LayoutId): string;
/** The layout value a target content entry produces, for callers that need it without a slide. */
export declare function layoutOf(entry: LayoutEntry, deck: Deck, sectionId: string): Layout | undefined;
/** Applies one layout to several slides, in order; the result per slide. */
export declare function applyLayoutToSlides(slides: ReadonlyArray<{
    slide: Slide;
    sectionId: string;
}>, layout: LayoutId, deck: Deck): {
    slideId: SlideId;
    result: ApplyLayoutResult;
}[];
export {};
