import type { PathDefinition, PresetDefinition } from './definitions.ts';
/** A rectangle in the box's space, in px. */
export type Box = {
    x: number;
    y: number;
    w: number;
    h: number;
};
/** A connection site on a shape: a point on the outline and the angle a connector leaves at, in degrees. */
export type ConnectionSite = {
    x: number;
    y: number;
    angle: number;
};
/** The fill mode of a geometry path (ECMA-376 20.1.10.37 ST_PathFillMode). */
export type GeometryFill = 'norm' | 'none' | 'lighten' | 'lightenLess' | 'darken' | 'darkenLess';
/** One path of a preset: its SVG path data, its fill mode and whether it draws an outline. */
export type GeometryPath = {
    d: string;
    fill: GeometryFill;
    stroke: boolean;
};
/**
 * An adjust handle evaluated at a size: its position in the box's space, the guides it moves and
 * the bounds of each, as numbers; answered and recorded, not drawn (docs/archive/rounds/VECTOR.md section 7).
 */
export type AdjustHandlePoint = {
    kind: 'xy' | 'polar';
    x: number;
    y: number;
    gdRefX?: string;
    minX?: number;
    maxX?: number;
    gdRefY?: string;
    minY?: number;
    maxY?: number;
    gdRefR?: string;
    minR?: number;
    maxR?: number;
    gdRefAng?: string;
    minAng?: number;
    maxAng?: number;
};
/** A preset evaluated at a size: its paths, its text rectangle, its sites and its handles. */
export type Geometry = {
    paths: GeometryPath[];
    textRect: Box;
    sites: ConnectionSite[];
    handles: AdjustHandlePoint[];
};
/** One degree in the file's angle unit (ECMA-376 20.1.10.3 ST_Angle: 60000ths of a degree). */
export declare const DEGREE = 60000;
/**
 * The built in guides of ECMA-376 20.1.10.56 at a box `w` by `h`: the box, its centre, the
 * fractions of the sides, the shorter and the longer side with their fractions, and the angles
 * in 60000ths of a degree, `cd3` included (the standard's list omits it and `curvedLeftArrow`'s
 * connection site reads it).
 */
export declare function builtinGuides(w: number, h: number): Map<string, number>;
/**
 * One guide formula (ECMA-376 20.1.9.11) over the table so far: the operation, then two or three
 * operands, each a guide name or an integer literal. An unknown operation is a thrown `RangeError`
 * naming the preset and the guide.
 */
export declare function evaluateFormula(fmla: string, guides: Map<string, number>, preset?: string, guide?: string): number;
/**
 * The guide table of a preset at a box `w` by `h`: the built in guides, then the `avLst` (the
 * block's adjust value at the entry's index when it is a finite number, the entry's `val` default
 * otherwise), then the `gdLst` in the file's order. `name` labels a thrown error.
 */
export declare function evaluateGuides(def: PresetDefinition, w: number, h: number, adjust: ReadonlyArray<number>, name?: string): Map<string, number>;
/**
 * One path of the `pathLst` as SVG path data in the box's space: a path with its own `w` and `h`
 * (28 presets, every flowchart preset among them) has every x, y, `wR` and `hR`, literal or guide,
 * multiplied by w/path.w and h/path.h; a path without them is in the box's space. `moveTo` writes
 * `M`, `lnTo` `H`, `V` or `L`, `quadBezTo` `Q`, `cubicBezTo` `C`, `close` `Z` (the current point
 * returns to the subpath's start) and `arcTo` the arcs of `arcTo` above.
 */
export declare function pathData(path: PathDefinition, guides: Map<string, number>, w: number, h: number, preset?: string): string;
/**
 * A preset of the definitions file evaluated at a box `w` by `h` with a block's adjust values
 * (fractions of 100000 in `avLst` order; a missing or non finite entry takes the default): one
 * SVG path string per `pathLst` entry with its fill mode and stroke flag, the text rectangle, the
 * connection sites in the file's order with the angle in degrees, and the adjust handles. A name
 * the file does not hold is a thrown `RangeError`; shapes.ts guards with `presetOf` first.
 */
export declare function presetGeometry(prstGeom: string, w: number, h: number, adjust: ReadonlyArray<number>): Geometry;
