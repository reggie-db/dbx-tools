import type { BlockType } from './blocks.ts';
import type { ColsRatio } from './deck.ts';
import type { BlockId } from './ids.ts';
import type { Flip, Position } from './position.ts';
export type Box = [number, number, number, number];
/** The sheet in px (SPEC 2.1). */
export declare const SHEET_WIDTH = 1600;
export declare const SHEET_HEIGHT = 900;
/** The content box: the slide inset 57 px with 72 by 80 padding (SPEC 2.1; DECK-GRAMMAR.md:15). */
export declare const CONTENT_BOX: Box;
/** Rails and rules at 56 px from the sheet edges (SPEC 2.1). */
export declare const RAIL_PX = 56;
/** The z a block sorts by: its recorded z, or 0. */
export declare function zOf(position: Position | undefined): number;
/** A rotation brought into [0, 360): 370 is 10, -90 is 270 (SPEC-2 2.1.1). */
export declare function normalizeRotation(degrees: number): number;
/** The flip after toggling one axis: h on nothing is h, h on h is nothing, v on h is hv (block.flip). */
export declare function toggleFlip(current: Flip | undefined, axis: 'h' | 'v'): Flip | undefined;
/** Boxes snap to this grid when no guide is closer (docs/freeform.md). */
export declare const FREEFORM_GRID = 8;
/** A guide within this many px wins over the grid. */
export declare const SNAP_DISTANCE = 6;
/** The column gap of `.cols` (head:83; deck.ts COLS_GAPS). */
export declare const COLS_GAP = 72;
/** The plate widths of the three full-picture kinds (SPEC 2.1). */
export declare const PLATE_WIDTHS: {
    readonly opener: 740;
    readonly mood: 560;
    readonly closing: 720;
};
export type Guide = {
    at: number;
    name: string;
};
/** Pixel widths of the two columns of a cols layout on the content width (render/geometry.ts). */
export declare function columnWidths(ratio: ColsRatio, gap?: number): [number, number];
/** The vertical guide lines (x values): rails, content edges and center, column seams, plate edges. */
export declare function verticalGuides(): Guide[];
/** The horizontal guide lines (y values): rules, content edges and center. */
export declare function horizontalGuides(): Guide[];
export declare const GUIDES: {
    readonly x: Guide[];
    readonly y: Guide[];
};
export declare function snapToGrid(value: number, grid?: number): number;
/** The nearest guide within the snap distance, else the grid. */
export declare function snapCoordinate(value: number, guides: ReadonlyArray<Guide>, distance?: number): {
    value: number;
    guide?: string;
};
/**
 * A box with its left, top, right and bottom edges snapped: each edge takes the nearest guide
 * within the snap distance or the grid, and the width and height keep at least one grid step.
 */
export declare function snapPosition(pos: Position): Position;
/** A box moved so its left and top edges snap, with its size kept; what align and distribute apply. */
export declare function snapOrigin(pos: Position): Position;
export declare function positionBox(pos: Position): Box;
/**
 * The axis aligned bounding box of a rotated position box (gslides-parity SPEC-2 0.107): the four
 * corners rotated about the centre and spanned. What the snap lines, `block.align`,
 * `block.distribute`, the marquee, `freeform/overlap`, `freeform/off-sheet` and the overlay's
 * union ring read for a rotated object; an unrotated box is its own bounding box. A flip mirrors
 * about the centre and leaves the bounding box where it is.
 */
export declare function boundingBox(pos: Position): Position;
/** True when the box lies inside the content box, where the renderer places it under `.in`. */
export declare function insideContent(pos: Position): boolean;
/**
 * Where a rotated object's bounding box lies against the 1600 by 900 sheet (SPEC-2 0.96):
 * `inside`, `crossing` an edge (part of it shows), or wholly `outside` (nothing of it shows).
 * `freeform/off-sheet` reads it: severity 3 for `outside`, 2 for `crossing`.
 */
export declare function offSheetKind(pos: Position): 'inside' | 'crossing' | 'outside';
/** True when any part of the rotated bounding box leaves the 1600 by 900 sheet (freeform/off-sheet). */
export declare function offSheet(pos: Position): boolean;
/** The area two boxes share, read over their rotated bounding boxes; 0 when they only touch. */
export declare function overlapArea(a: Position, b: Position): number;
export declare function boxesOverlap(a: Position, b: Position): boolean;
export declare const ALIGN_EDGES: readonly ['left', 'center', 'right', 'top', 'middle', 'bottom'];
export type AlignEdge = (typeof ALIGN_EDGES)[number];
export declare const ALIGN_TARGETS: readonly ['selection', 'content', 'sheet'];
export type AlignTarget = (typeof ALIGN_TARGETS)[number];
export declare const DISTRIBUTE_AXES: readonly ['horizontal', 'vertical'];
export type DistributeAxis = (typeof DISTRIBUTE_AXES)[number];
export declare const ORDER_MOVES: readonly ['front', 'back', 'forward', 'backward'];
export type OrderMove = (typeof ORDER_MOVES)[number];
/**
 * The reference `block.align` resolves when `to` is not set (gslides-parity SPEC-2 0.80): the
 * selection for several blocks, the sheet for one (Google's Align and Center on page act on the
 * slide with one object selected).
 */
export declare function resolveAlignTarget(positions: ReadonlyArray<Position>, target: AlignTarget | undefined): AlignTarget;
/**
 * The reference box an alignment works against (gslides-parity SPEC-2 0.80): the selection's
 * union for several blocks, the sheet for one block (Google's Center on page reading), or the box
 * named by `to`. The union reads the rotated bounding boxes (0.107).
 */
export declare function alignReference(positions: ReadonlyArray<Position>, target: AlignTarget | undefined): Box;
/** The union of the rotated bounding boxes of several positions, as a box. */
export declare function unionBox(positions: ReadonlyArray<Position>): Box;
/**
 * The positions moved so the named edge sits on the reference's edge; sizes are unchanged. With
 * `snap` the selection's shared edge snaps to the guides and the grid once, so the aligned blocks
 * still share one edge after the snap. The sheet's and the content box's edges and centres are
 * lines themselves and stay exact (the grid would put the sheet's bottom at 904, off the sheet;
 * VERIFICATION-2 finding 7), and a snap that would carry the line off the sheet keeps the exact
 * line.
 */
export declare function alignPositions(positions: ReadonlyArray<Position>, edge: AlignEdge, target?: AlignTarget, snap?: boolean): Position[];
/**
 * The positions spread along an axis: sorted by their leading edge, the first and last stay
 * where they are and the others take equal gaps between them, or every gap becomes `gap` from
 * the first when one is given. Returned in the input order.
 */
export declare function distributePositions(positions: ReadonlyArray<Position>, axis: DistributeAxis, gap?: number): Position[];
/**
 * The positions after a rotation by `by` degrees: about each box's own centre (`each`), or about
 * the centre of the selection's union (`selection`), which moves each member's centre around the
 * union centre and adds the angle to its own rotation (a group rotation, SPEC-2 6.2). Rotations
 * are normalized to [0, 360); a result of 0 removes the field.
 */
export declare function rotatePositions(positions: ReadonlyArray<Position>, by: number, about?: 'each' | 'selection'): Position[];
/**
 * The positions after a flip on one axis (SPEC-2 0.102): each box's `flip` toggles; about the
 * selection every member's box also mirrors about the union centre and its rotation becomes 360
 * minus the angle, so a mirrored group keeps its shape. A resulting flip of nothing removes the
 * field.
 */
export declare function flipPositions(positions: ReadonlyArray<Position>, axis: 'h' | 'v', about?: 'each' | 'selection'): Position[];
/**
 * The positions of a group's members after the union box is resized to `to` (SPEC-2 0.102):
 * every member's box scales by the union's x and y factors about the union's origin; rotation
 * and flip are untouched.
 */
export declare function scalePositions(positions: ReadonlyArray<Position>, to: Box): Position[];
/** Blocks in paint order: by z ascending, document order breaking ties. */
export declare function sortByZ<T extends {
    pos?: Position;
}>(blocks: ReadonlyArray<T>): T[];
/**
 * The z of every block after one block moves through the stack: the stack is renumbered 0 to
 * n - 1 in paint order so the result is dense and a repeated `forward` keeps climbing. `{ z }` puts
 * the block at that rank, clamped to the stack.
 */
export declare function reorderZ(blocks: ReadonlyArray<{
    id: BlockId;
    pos?: Position;
}>, blockId: BlockId, move: OrderMove | {
    z: number;
}): Record<BlockId, number>;
/** The eight resize handles, compass named, in the order the overlay draws them. */
export type ResizeHandle = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export declare const RESIZE_HANDLES: readonly ResizeHandle[];
export type ResizeModifiers = {
    /** Shift: a corner keeps the aspect ratio, an edge scales the other side from its own */
    shift?: boolean;
    /** Alt (Option on a Mac): the box resizes about its centre */
    alt?: boolean;
    /** the inspector's Lock aspect ratio toggle; the same rule as Shift */
    lock?: boolean;
};
/**
 * The kind of the object a handle resizes, for the aspect rule: a block type, `plate` for the
 * box block of a converted picture kind (its group tag is canvas.ts CANVAS_GROUP), `group` for
 * the union of a multi selection.
 */
export type ResizeKind = BlockType | 'plate' | 'group';
/**
 * The kinds whose corner handles keep the aspect ratio without Shift, as Google's do for an image
 * (R04 B7): the picture, the icon, the material, the mark and the plate. A shape, a text box, a
 * table, a chart, a diagram, a line and a group resize freely; Shift or the inspector's lock
 * keeps their ratio.
 */
export declare const ASPECT_LOCKED_KINDS: ReadonlySet<ResizeKind>;
export declare function locksAspect(kind: ResizeKind | undefined): boolean;
/**
 * The snap of an unrotated object's moving edges: each function takes the sheet coordinate of
 * the edge that moves (the x of a left or right edge, the y of a top or bottom edge) and returns
 * the coordinate it lands on. The caller records the guide lines it drew; a rotated object gets
 * no snap because its edges are not sheet lines.
 */
export type ResizeSnap = {
    x?: (edge: number) => number;
    y?: (edge: number) => number;
};
export type ResizeOptions = {
    /** the smallest width and height, RESIZE_MIN_SIZE unless set */
    min?: number;
    snap?: ResizeSnap;
};
/** The smallest side a handle drag leaves, in sheet pixels (the viewer's FREE_MIN_SIZE). */
export declare const RESIZE_MIN_SIZE = 16;
export type ResizeBox = {
    x: number;
    y: number;
    w: number;
    h: number;
};
/** A vector turned by `degrees` clockwise (the CSS rotate direction on a sheet whose y grows down). */
export declare function rotateVector(dx: number, dy: number, degrees: number): {
    dx: number;
    dy: number;
};
/** A value at the canvas precision, 1/64 px (the measurer's LayoutUnit), so a rotated result carries no float noise. */
export declare function round64(value: number): number;
/**
 * One resize of a box by one of its eight handles (SPEC-2 6.1 row 9; SPEC-5-amendments A4): the
 * pure function the gesture, the inspector and the keyboard nudge share, so every surface lands
 * the same `pos`.
 *
 * `delta` is the pointer's travel in sheet pixels (the client delta divided by the sheet scale
 * once, so the zoom does not matter); for a rotated object it is turned back into the object's
 * own axes, so the handle moves along the rotated edge. The dragged edge or corner moves by the
 * delta and the opposite edge or corner stays where it is on the sheet: for a rotated object the
 * anchored point is kept in sheet space and `x, y` are rebuilt from it and the new size, because
 * the renderer rotates the box about its own centre and a plain change of `w` or `h` would move
 * that centre and drag the anchored edge with it (hotfix-3 cause R3). Alt resizes about the
 * centre instead: both opposite edges move. A corner keeps the aspect ratio for the kinds of
 * ASPECT_LOCKED_KINDS, and every handle does under Shift or the inspector's lock; the axis with the larger
 * relative change leads and the other follows; an edge handle under the aspect rule scales the
 * other side from its own, growing from the left or the top. Neither side drops under `min`.
 * The unrotated case snaps its moving edges through `snap` (the caller's lines and grid) and
 * lands on whole pixels; a rotated result is rounded to 1/64 px.
 */
export declare function resizeBox(handle: ResizeHandle, delta: {
    dx: number;
    dy: number;
}, modifiers: ResizeModifiers, rotation: number, kind: ResizeKind | undefined, box: ResizeBox, options?: ResizeOptions): ResizeBox;
/**
 * The four corners of a box rotated about its centre in sheet pixels, top left first and
 * clockwise: what a test or a probe reads to check that a handle's opposite corner stayed put.
 */
export declare function rotatedBoxCorners(box: ResizeBox, rotation: number): {
    x: number;
    y: number;
}[];
export type SnapAxis = 'x' | 'y';
/**
 * Where a snap line comes from: the grid, a GT line (rail, content box, seam, plate edge), another
 * object's edge or centre, the sheet's edge or centre, a deck guide (SPEC-2 2.10) or an equal
 * spacing match (SPEC-2 6.1 row 7).
 */
export type SnapKind = 'grid' | 'rail' | 'content' | 'seam' | 'plate' | 'edge' | 'center' | 'sheet' | 'guide' | 'spacing';
/**
 * One snap line: a vertical (`axis: 'x'`) or horizontal (`axis: 'y'`) line at `at`, spanning
 * `from` to `to` along its own direction, so the overlay can draw the guide over the source and
 * the snapped box together.
 */
export type SnapLine = {
    axis: SnapAxis;
    at: number;
    kind: SnapKind;
    from: number;
    to: number;
};
/**
 * The sheet's own snap lines, from GUIDES: the four rails at 56 px span the whole sheet; the
 * content box's edges and centers, the column seams of the three named ratios (both sides of the
 * gap) and the plate edges span the content box.
 */
export declare function sheetSnapLines(): SnapLine[];
/** The sheet's own edges and centre (SPEC-2 6.1 row 7: "the sheet's edges and centre"). */
export declare function sheetEdgeLines(): SnapLine[];
/** The deck's guides as snap lines spanning the sheet (SPEC-2 2.10, 6.1 row 31). */
export declare function deckGuideLines(guides: {
    x: ReadonlyArray<number>;
    y: ReadonlyArray<number>;
} | undefined): SnapLine[];
/**
 * Shift constrains a move to one axis: the axis of the larger delta keeps its value and the other
 * is zero (SPEC-2 6.1 row 7).
 */
export declare function axisLock(dx: number, dy: number): {
    dx: number;
    dy: number;
};
/** The six snap lines of a box: its left, center and right, its top, middle and bottom. */
export declare function boxSnapLines(box: readonly [number, number, number, number]): SnapLine[];
/** True for the sheet's own centre line on its axis (sheetEdgeLines: x 800, y 450). */
export declare function isSheetCentreLine(line: SnapLine): boolean;
export type SnapResult = {
    box: [number, number, number, number];
    guides: SnapLine[];
};
/**
 * A box moved by (dx, dy) and snapped: its left, center and right against the vertical lines,
 * its top, middle and bottom against the horizontal ones, else its top left corner on the grid.
 * The result is rounded to whole sheet pixels, which is what `pos` stores.
 */
export declare function snapMove(box: readonly [number, number, number, number], dx: number, dy: number, lines: SnapLine[], options?: {
    grid?: boolean;
    /** the resting boxes the equal spacing guides read (SPEC-2 6.1 row 7); none skips them */
    spacing?: ReadonlyArray<readonly [number, number, number, number]>;
}): SnapResult;
/**
 * A box resized from one of eight handles by (dx, dy) in sheet pixels: `resizeBox` above with
 * the line and grid snap on the moving edges of an unrotated object. Only the moving edges snap,
 * the opposite edges hold, no side drops under `min`. With `aspect` (Shift) the corner handles
 * keep the box's ratio from the dominant delta and an edge handle scales the other side from its
 * own; `kind` locks a picture's, an icon's, a material's, a mark's or a plate's corners without
 * Shift; `alt` resizes about the centre; a `rotation` turns the delta into the object's axes and
 * keeps the anchored edge on the sheet, and such an object is never snapped (its edges are not
 * sheet lines). The dependent side of the aspect rule skips the line snap so the ratio holds
 * exactly.
 */
export declare function snapResize(box: readonly [number, number, number, number], dir: ResizeHandle, dx: number, dy: number, lines: SnapLine[], options?: {
    aspect?: boolean;
    min?: number;
    grid?: boolean;
    alt?: boolean;
    rotation?: number;
    kind?: ResizeKind;
}): SnapResult;
/** Guides on the same axis at the same position become one, spanning both extents (Guides.tsx). */
export declare function mergeGuides(guides: readonly SnapLine[]): SnapLine[];
type Point = {
    x: number;
    y: number;
};
/** Shift snaps the rotation to multiples of this many degrees (R05 C5). */
export declare const ROTATE_SNAP_DEG = 15;
/**
 * The angle of a point about a centre in degrees clockwise from the top (the handle's rest
 * position), in [0, 360).
 */
export declare function angleAbout(centre: Point, point: Point): number;
/** An angle snapped to the nearest multiple of `step`, normalized. */
export declare function snapAngle(degrees: number, step?: number): number;
/**
 * The rotation a handle drag stands for: the object's angle when the drag began plus the angle
 * the pointer swept about the box centre; Shift snaps the result to 15 degree steps. Rounded to
 * whole degrees without Shift, so the write is a readable number.
 */
export declare function rotationFromDrag(startAngle: number, centre: Point, from: Point, to: Point, options?: {
    shift?: boolean;
}): number;
export {};
