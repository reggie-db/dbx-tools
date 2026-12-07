import type { CompositeBlock } from '../blocks.ts';
export type Track = {
    kind: 'px';
    px: number;
} | {
    kind: 'fr';
    fr: number;
} | {
    kind: 'auto';
};
/** The default composite gap, the deck's `.stack` gap (head:86). */
export declare const COMPOSITE_DEFAULT_GAP = 22;
/** The tracks of a template with `repeat(n, track)` expanded. */
export declare function parseTracks(template: string): Track[];
/** True when the template is one track that fills the slot (`1fr`, `minmax(0, 1fr)`, `100%`). */
export declare function isSingleTrack(template: string): boolean;
/**
 * The width of every track in sheet pixels for a container width and a gap, or undefined when a
 * track is `auto` (content sized, unknown without a browser). `space-between` leaves fixed tracks
 * at their size; fr tracks share what the fixed ones leave.
 */
export declare function trackWidths(template: string, containerWidth: number, gap?: number): number[] | undefined;
/**
 * The width available to each cell of a composite in sheet pixels, in cell order: spans add the
 * spanned tracks and the gaps between them; a cell past the explicit tracks wraps onto the next
 * row and takes the track at its column. Undefined entries mean the width is unknown.
 */
export declare function cellWidths(block: Pick<CompositeBlock, 'tracks' | 'gap' | 'cells'>, containerWidth: number | undefined): (number | undefined)[];
