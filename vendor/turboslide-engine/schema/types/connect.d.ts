import type { Block, ConnectorAxis, ShapeBlock, ShapeOrientation } from './blocks.ts';
import type { Slide } from './deck.ts';
import type { BlockId } from './ids.ts';
import type { Mutation } from './mutations.ts';
import type { Position } from './position.ts';
export type Point = {
    x: number;
    y: number;
};
/** A connector: a shape block of a line kind whose ends may attach (SPEC-2 2.4.7). */
export declare function isConnector(block: Block): block is ShapeBlock;
/** True for a block a connector may attach to: positioned and not a line kind. */
export declare function canAttach(block: Block): boolean;
/**
 * The direction a site faces in sheet space, in degrees clockwise from the right: the preset's
 * angle turned by the target's rotation and mirrored by its flip (a horizontal flip sends a
 * right facing site left, a vertical one sends up to down). Undefined for a target without a
 * position or a site out of range.
 */
export declare function siteAngleAt(block: Block, site: number): number | undefined;
/**
 * The axis a connector leaves and arrives along, from the sites its ends sit on (the polish round,
 * docs/archive/rounds/POLISH.md item 33; audit-objects item 16: the curve from A's bottom site ran along A's
 * bottom edge). Each attached end takes the axis its site faces and a loose end takes the other's.
 * Two ends on one axis give the S of `bentConnector3`, horizontal or vertical; ends on different
 * axes give the L of `bentConnector2`, named as the leaving axis then the arriving one (the fix
 * round; the verifier's item 27: a shape turned a quarter sends its bottom site sideways while
 * the other shape's top site still faces up, and the elbow arrived sideways at it). A connector
 * with no attached end answers undefined and keeps whatever it holds.
 */
export declare function connectorAxis(connect: ShapeBlock['connect'], byId: ReadonlyMap<string, Block>): ConnectorAxis | undefined;
/** How many connection sites a target offers (what `connect.site` is checked against). */
export declare function siteCount(block: Block): number;
/** The connection sites of a target in sheet pixels, rotated and mirrored as it is drawn (0.107). */
export declare function targetSites(block: Block): Point[];
/** One site of a target in sheet pixels, or undefined when the index is out of range. */
export declare function siteAt(block: Block, site: number): Point | undefined;
/** The site of a target nearest to a point, with its distance; undefined for a target with none. */
export declare function nearestSite(block: Block, point: Point): {
    site: number;
    point: Point;
    distance: number;
} | undefined;
/** The orientation a line kind resolves to when none is written (primitives.ts `lineEnds`). */
export declare function resolvedOrientation(pos: Position, orientation: ShapeOrientation | undefined): ShapeOrientation;
/**
 * The two ends of a connector in sheet pixels, start then end, as the renderer draws them: a
 * horizontal line runs left to right along the box's middle, a vertical one top to bottom down
 * its centre, `diagonal-down` from the top left to the bottom right corner, `diagonal-up` from
 * the bottom left to the top right.
 */
export declare function connectorEnds(block: ShapeBlock, pos?: Position): {
    start: Point;
    end: Point;
};
/**
 * The box and orientation of a connector between two points (SPEC-2 2.4.7): the line's box spans
 * the points; an axis aligned line keeps its current thickness centred on the line so its heads
 * keep their size. When the points run right to left (or bottom to top for a vertical line) the
 * orientation cannot express the direction, so `swapped` is true and the caller exchanges the
 * start and end fields (the attachments and the decorations), which draws the same picture.
 */
export declare function connectorBetween(current: ShapeBlock, start: Point, end: Point): {
    pos: Position;
    orientation: ShapeOrientation;
    swapped: boolean;
};
/**
 * The connector's fields after its ends land on two points: `pos`, `orientation`, the start and
 * end fields exchanged when the direction reversed, and, when the slide's blocks are given, the
 * `axis` its attached sites ask for (an elbow or curved connector; the field is left alone on
 * every other kind and when no end is attached).
 */
export declare function connectorFieldsBetween(current: ShapeBlock, start: Point, end: Point, connect: ShapeBlock['connect'], byId?: ReadonlyMap<string, Block>): Partial<ShapeBlock> & {
    pos: Position;
};
/** True when the connector's attached ends lie on their sites within the tolerance (the validator's check). */
export declare function attachedEndsOnSites(connector: ShapeBlock, byId: ReadonlyMap<string, Block>, tolerance?: number): {
    end: 'start' | 'end';
    distance: number;
}[];
/**
 * The `block.set` mutations that put each attached end of every connector attached to one of
 * `movedIds` back on its target's site (SPEC-2 2.4.7), reading the slide as it is after the move.
 * A connector both of whose ends move keeps its shape; one end moving rewrites `pos` and
 * `orientation` in one `block.set` each, so the follow travels in the gesture's write.
 */
export declare function followConnectors(slide: Slide, movedIds: ReadonlyArray<BlockId>): Mutation[];
/**
 * The `block.set /connect` mutations that detach a connector moved by its body from every target
 * that did not move with it (the polish round, docs/archive/rounds/POLISH.md item 27; audit-objects item 7: the
 * moved connector drew dangling and snapped back on the target's next move). Google detaches
 * both ends of a dragged connector; a selection moved as one keeps the attachments between its
 * members, since the ends still lie on their sites. The editor's free-move gesture and the arrow
 * key nudge call it with the moved ids after `followConnectors`; the line-end gesture, which just
 * wrote an attachment, never does.
 */
export declare function detachMovedConnectors(slide: Slide, movedIds: ReadonlyArray<BlockId>): Mutation[];
/** The `connect` a connector keeps after a target left the slide (block.remove clears the attachment). */
export declare function detachFrom(connect: ShapeBlock['connect'], removedIds: ReadonlyArray<BlockId>): ShapeBlock['connect'];
/** The mutations that clear every attachment to the removed blocks on the slide's connectors. */
export declare function detachConnectors(slide: Slide, removedIds: ReadonlyArray<BlockId>): Mutation[];
/**
 * A duplicated connector's attachments renamed to the copies of its targets (block.duplicate of a
 * target together with its connectors), and dropped where the target was not copied.
 */
export declare function renameConnectorRefs(connect: ShapeBlock['connect'], mapping: ReadonlyMap<BlockId, BlockId>): ShapeBlock['connect'];
/**
 * The connector's fields after one end is attached to a site (line.set with `connect`, the
 * editor's reroute): the end moves onto the site, the other end stays, and `connect` records the
 * attachment; `null` for a site detaches the end where it is.
 */
export declare function attachConnector(connector: ShapeBlock, byId: ReadonlyMap<string, Block>, edits: {
    start?: {
        block: BlockId;
        site: number;
    } | null;
    end?: {
        block: BlockId;
        site: number;
    } | null;
}): Partial<ShapeBlock> & {
    pos: Position;
};
