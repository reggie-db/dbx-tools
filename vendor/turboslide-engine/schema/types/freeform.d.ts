import type { Block } from './blocks.ts';
import type { ContentSlide, Layout, SlotName } from './deck.ts';
import type { Box } from './geometry.ts';
export type { AlignEdge, AlignTarget, DistributeAxis, Guide, OrderMove } from './geometry.ts';
export { ALIGN_EDGES, ALIGN_TARGETS, COLS_GAP, DISTRIBUTE_AXES, FREEFORM_GRID, GUIDES, ORDER_MOVES, PLATE_WIDTHS, SNAP_DISTANCE, alignPositions, alignReference, boundingBox, boxesOverlap, columnWidths, distributePositions, flipPositions, horizontalGuides, insideContent, offSheet, offSheetKind, overlapArea, positionBox, reorderZ, resolveAlignTarget, rotatePositions, scalePositions, snapCoordinate, snapOrigin, snapPosition, snapToGrid, sortByZ, unionBox, verticalGuides, } from './geometry.ts';
/** Boxes of every slot of a layout in sheet pixels; heights are the content height (render/geometry.ts). */
export declare function layoutSlotBoxes(layout: Layout): Partial<Record<SlotName, Box>>;
/** The blocks of a content slide in reading order: slot order for a grammar layout, y then x for freeform. */
export declare function readingOrder(slide: ContentSlide): {
    slot: SlotName;
    block: Block;
}[];
/**
 * The slide under another layout (slide.setLayout). To freeform: every block keeps its slot's
 * column and the blocks of one slot share its height in document order, on the grid, so the
 * slide reads as it did and the designer drags from there. From freeform to a grammar layout:
 * positions are dropped and the blocks fall into the target slots by geometry (the two columns
 * of cols by the block's center, the head of a split takes the headings, the rest is the body,
 * one slot takes everything). Between grammar layouts the slots map by index (left to head, right
 * to body) and a slot the target lacks folds into the last one.
 */
export declare function convertLayout(slide: ContentSlide, layout: Layout): ContentSlide;
