import type { Box, ConnectionSite, Geometry } from './shapes/geometry.ts';
export type { AdjustHandlePoint, Box, ConnectionSite, Geometry, GeometryFill, GeometryPath, } from './shapes/geometry.ts';
export declare const SHAPE_CATEGORIES: readonly ['shapes', 'arrows', 'callouts', 'equation'];
export type ShapeCategory = (typeof SHAPE_CATEGORIES)[number];
/** Google's category labels (SPEC-2 4.1, insert.shape.*). */
export declare const SHAPE_CATEGORY_LABELS: Readonly<Record<ShapeCategory, string>>;
export type ShapePresetRow = {
    /** The id a block writes in `shape`, which is the ECMA name. */
    id: string;
    label: string;
    category: ShapeCategory;
    /** The `prstGeom` name written to the PPTX; the id itself (0.47: the ECMA spelling, never the pptxgenjs enum). */
    prstGeom: string;
};
type Row = [id: string, label: string];
declare const SHAPES: Row[];
declare const ARROWS: Row[];
declare const CALLOUTS: Row[];
declare const EQUATION: Row[];
/** The 135 presets in picker order: Shapes, Arrows, Callouts, Equation (SPEC-2 2.3). */
export declare const SHAPE_PRESETS: ReadonlyArray<ShapePresetRow>;
export declare const SHAPE_PRESET_IDS: readonly string[];
/** A preset id as a type: the union of the 135 names. */
export type ShapePresetId = (typeof SHAPES)[number][0] | (typeof ARROWS)[number][0] | (typeof CALLOUTS)[number][0] | (typeof EQUATION)[number][0];
/** The freeform round's ids, kept so a stored deck reads unchanged; each maps to a preset. */
export declare const LEGACY_SHAPE_IDS: readonly ['rectangle', 'rounded', 'ellipse', 'line', 'arrow'];
export type LegacyShapeId = (typeof LEGACY_SHAPE_IDS)[number];
/** The legacy closed ids and the preset each one draws. */
export declare const LEGACY_PRESETS: Readonly<Record<'rectangle' | 'rounded' | 'ellipse', string>>;
/** The line kinds of SPEC-2 2.4: the two legacy ones, the two connectors, the three path kinds. */
export declare const LINE_KINDS: readonly ['line', 'arrow', 'elbow', 'curved', 'curve', 'polyline', 'scribble'];
export type LineKind = (typeof LINE_KINDS)[number];
/** Google's labels for the line tools (SPEC-2 4.1, insert.line.*). */
export declare const LINE_KIND_LABELS: Readonly<Record<LineKind, string>>;
/** The line kinds whose ends may attach to a shape's connection site (SPEC-2 2.4.7). */
export declare const CONNECTOR_KINDS: readonly ['line', 'arrow', 'elbow', 'curved'];
/** The line kinds drawn through `points` (SPEC-2 2.4.3, 2.4.4). */
export declare const PATH_KINDS: readonly ['curve', 'polyline', 'scribble'];
/** The ECMA connector geometries the two connector kinds export as (SPEC-2 2.4.1, 2.4.2). */
export declare const CONNECTOR_PRST: Readonly<Record<'elbow' | 'curved', string>>;
export declare function isLineKind(kind: string): kind is LineKind;
export declare function isConnectorKind(kind: string): boolean;
export declare function isPathKind(kind: string): boolean;
export declare function isShapePresetId(kind: string): boolean;
/** A closed shape: a preset or one of the three legacy closed ids; never a line kind. */
export declare function isClosedShapeKind(kind: string): boolean;
/** The preset a shape id draws: itself, or the preset behind a legacy id; undefined for a line. */
export declare function presetOf(kind: string): ShapePresetRow | undefined;
/** The adjust guide names of a preset in ECMA order: what `adjust` indexes (SPEC-2 2.3.2). */
export declare function shapeGuides(kind: string): string[];
/** The default adjust values of a preset as fractions of 100000, in guide order. */
export declare function shapeAdjustDefaults(kind: string): number[];
/** Google's ten line decorations (R05 E2 ArrowStyle; SPEC-2 2.4.5). */
export declare const LINE_ENDS: readonly ['none', 'fillArrow', 'stealth', 'fillCircle', 'fillSquare', 'fillDiamond', 'openArrow', 'openCircle', 'openSquare', 'openDiamond'];
export type LineEnd = (typeof LINE_ENDS)[number];
export declare const LINE_END_LABELS: Readonly<Record<LineEnd, string>>;
/** Google's six dash styles (R05 E2 DashStyle; SPEC-2 0.13), one to one with pptxgenjs dashType. */
export declare const DASHES: readonly ['solid', 'dot', 'dash', 'dashDot', 'longDash', 'longDashDot'];
export type Dash = (typeof DASHES)[number];
export declare const DASH_LABELS: Readonly<Record<Dash, string>>;
/** The SVG dash array of a dash at a stroke width (SPEC-2 2.3.3); '' for solid. */
export declare function dashArray(dash: Dash | undefined, width: number): string;
/** The pptxgenjs `dashType` for a dash (SPEC-2 2.3.3). */
export declare const DASH_PPTX: Readonly<Record<Dash, string>>;
/** The pptxgenjs arrow head for a decoration, and whether it is a substitution the report names (SPEC-2 2.4.5). */
export declare const LINE_END_PPTX: Readonly<Record<LineEnd, {
    head: string;
    exact: boolean;
}>>;
/** The eight sites of a rectangle: the four side midpoints, then the four corners (SPEC-2 2.4.7). */
export declare function rectSites(w: number, h: number): ConnectionSite[];
/**
 * The whole geometry of a shape at a size with its adjust values (docs/archive/rounds/VECTOR.md 2.2): the
 * preset's evaluated definition, with `rect` alone keeping eight sites (the four of its ECMA list,
 * whose order matches `rectSites`, then the four corners appended), so a stored `connect.site` on
 * a rectangle keeps its meaning; a line kind and an unknown kind answer the box's geometry.
 */
export declare function shapeGeometry(kind: string, w: number, h: number, adjust?: ReadonlyArray<number>): Geometry;
/**
 * The SVG path data of a shape at a size, on the half pixel grid, with the adjust values applied:
 * the `d` strings of every path of the preset's geometry joined by a space (the picker strokes the
 * outline and a mask clips to the filled subpaths, so one string serves both); a line kind and an
 * unknown kind draw the box.
 */
export declare function shapePath(kind: string, w: number, h: number, adjust?: ReadonlyArray<number>): string;
/**
 * The text rectangle of a shape at a size (SPEC-2 2.2.17): the preset's ECMA `rect` evaluated
 * with its adjust values (a rounded rectangle's steps in by `x1 * 29289 / 100000` on every side, a
 * right arrow's is the shaft), the whole box for a line kind or an unknown kind. The `.shape-text`
 * layer sits here; the Editable PPTX export subtracts this rectangle from the measured insets so
 * PowerPoint, which applies the preset's own rectangle, does not inset the text twice
 * (docs/archive/rounds/VECTOR.md 2.3, 2.5).
 */
export declare function textInset(kind: string, w: number, h: number, adjust?: ReadonlyArray<number>): Box;
/**
 * The connection sites of a shape at a size, in the order the definitions file lists them, which
 * `connect.site` indexes (SPEC-2 2.4.7): the preset's `cxnLst` (`rect` with the four corners
 * appended); a box, a picture, a chart, a table, a text box, a line kind or an unknown kind uses
 * the eight sites of a rectangle.
 */
export declare function sites(kind: string, w: number, h: number, adjust?: ReadonlyArray<number>): ConnectionSite[];
/**
 * The marker path of a line decoration, drawn with the line's end at the origin pointing along
 * +x, at `size` px (8 for the arrows, 6 for the others; SPEC-2 2.4.5); the fill variants are
 * filled, the open ones stroked. 'none' is the empty path.
 */
export declare function lineEndPath(kind: LineEnd, size?: number): string;
/** True for the filled decorations; the open ones draw the outline in the line colour. */
export declare function lineEndFilled(kind: LineEnd): boolean;
