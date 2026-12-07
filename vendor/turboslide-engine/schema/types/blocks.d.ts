import { z } from 'zod';
import type { Color } from './color.ts';
import type { AssetId, BlockId } from './ids.ts';
import type { Dash, LineEnd, LineKind, ShapePresetId, LegacyShapeId } from './shapes.ts';
import type { IconColor, IconName } from './icons.ts';
import type { Position } from './position.ts';
import type { BlockLink, BulletPreset, ListMarker, NumberPreset, Text } from './text.ts';
import type { Typography } from './typography.ts';
import type { MaterialBlock } from './blocks/material.ts';
import type { TableFields } from './blocks/table.ts';
import type { ChartFields } from './blocks/chart.ts';
import type { PictureDither } from './blocks/dither.ts';
/** The table block's parts live in blocks/table.ts (gslides-parity SPEC 7.3). */
export type { CellBorder, TableAlign, TableBorder, TableBorderWeight, TableCellStyle, TableColumn, TableCommand, TableEdit, TableRow, TableSize, TableSpan, TableValign, } from './blocks/table.ts';
export { TABLE_ALIGNS, TABLE_BORDER_WEIGHTS, TABLE_MAX_COLUMNS, TABLE_MAX_ROWS, TABLE_SIZES, TABLE_VALIGNS, applyTableCommand, emptyTable, isCoveredCell, spanAt, spanCells, tableColumnSchema, tableRowSchema, tableSizeProblem, } from './blocks/table.ts';
/** The chart block's parts live in blocks/chart.ts (gslides-parity SPEC-2 2.8). */
export type { ChartFields, ChartKind, ChartLegend, ChartNumberFormat, ChartSeries, } from './blocks/chart.ts';
export { CHART_KINDS, CHART_LEGENDS, CHART_MAX_CATEGORIES, CHART_MAX_SERIES, CHART_NUMBER_FORMATS, chartProblem, emptyChart, } from './blocks/chart.ts';
/** The shape presets, line kinds, decorations and dashes live in shapes.ts (gslides-parity SPEC-2 2.3, 2.4). */
export type { Dash, LineEnd, LineKind, ShapePresetId } from './shapes.ts';
export { DASHES, LINE_ENDS, LINE_KINDS, SHAPE_PRESETS, SHAPE_PRESET_IDS } from './shapes.ts';
/** The material block lives in blocks/material.ts (SPEC 5.3, 5.4; M5 item 3). */
export type { MaterialBlock, MaterialPlateSide, MaterialRecipe, MaterialUniformValue, MaterialUniforms, } from './blocks/material.ts';
export { MATERIAL_ANCHORS, MATERIAL_PLATE_SIDES, materialBlockSchema, materialRecipeOf, materialUniformsSchema, } from './blocks/material.ts';
/**
 * Unknown fields survive under `ext` on exactly three levels: Slide, Block and Asset (SPEC 4.1).
 * The importer's residual CSS is made safe inside a style element on the way in (ext.ts).
 */
export declare const extSchema: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
export type Icon = {
    name: IconName;
    color?: IconColor;
};
/** ext: the external link glyph after a link (head:121). */
export type RowItem = {
    key: Text;
    icon?: Icon;
    value: Text;
    ext?: true;
};
/** `level` is the list level 1 to 9 when the block draws glyphs or numerals (gslides-parity SPEC-2 2.2.12). */
export type PlainItem = {
    text: Text;
    icon?: Icon;
    no?: true;
    level?: number;
};
/** The declared, lintable form of svg.dia; with fit 'slot' the renderer sets w to the slot width. */
export type Diagram = {
    w: number;
    h: number;
    lines: {
        x1: number;
        y1: number;
        x2: number;
        y2: number;
        stroke: 'ink' | 'mid' | 'hair';
        width?: 1 | 1.5;
    }[];
    rects: {
        x: number;
        y: number;
        w: number;
        h: number;
        fill: 'ink' | 'paper' | 'plate' | 'none';
        stroke?: 'ink' | 'mid' | 'hair';
        opacity?: number;
    }[];
    /** 11 px squares (DECK-GRAMMAR.md:44). */
    markers: {
        x: number;
        y: number;
    }[];
    texts: {
        x: number;
        y: number;
        text: string;
        size: 20 | 26 | 18;
        anchor?: 'start' | 'middle' | 'end';
    }[];
    icons: {
        name: IconName;
        x: number;
        y: number;
        size: 24 | 20;
        color?: IconColor;
    }[];
    marks: {
        x: number;
        y: number;
        w: number;
        h: number;
        iso?: true;
    }[];
    /**
     * Closed shapes with three or more corners: the faces of the isometric plate (s25:57-60) and any
     * other declared polygon. Optional so a diagram written before M5 reads back unchanged.
     */
    polygons?: {
        points: [number, number][];
        fill: 'ink' | 'paper' | 'plate' | 'none';
        opacity?: number;
        stroke?: 'ink' | 'mid' | 'hair';
        width?: 1 | 1.5;
    }[];
};
/** The whole-object link of gslides-parity SPEC 7.2.7 lives in text.ts beside the slide link forms. */
export type { BlockLink } from './text.ts';
export { blockLinkSchema, blockLinkField, blockLinkSlide } from './text.ts';
export type { DitherCell, DitherChannel, DitherPattern, DitherPolarity, DitherTone, PictureDither, ResolvedDither, } from './blocks/dither.ts';
export { DITHER_CELLS, DITHER_CHANNELS, DITHER_DEFAULT_PATTERN, DITHER_DEFAULTS, DITHER_NO_SOURCE_MESSAGE, DITHER_PATTERNS, DITHER_PHOTOGRAPH_PRESET, DITHER_PHOTOGRAPH_VALUE, DITHER_POLARITIES, DITHER_TOGGLE_VALUE, DITHER_TONES, ditherPresetOf, pictureDitherSchema, resolveDither, } from './blocks/dither.ts';
/**
 * `pos` is the block's box on a canvas slide, a content slide on the freeform layout
 * (position.ts; gslides-parity SPEC-2 1.1); validate.ts keeps it there only; `link` is SPEC 7.2.7;
 * `alt` is the block's own description (SPEC-2 0.51), which the export writes as the object's alt
 * text; a block that shows an asset keeps the description on the asset instead.
 */
export type BlockBase = {
    id: BlockId;
    ext?: Record<string, unknown>;
    pos?: Position;
    link?: BlockLink;
    alt?: string;
};
/** Text fitting (gslides-parity SPEC-2 2.1.5, 0.23): explicit writes, never a render time fit. */
export declare const AUTOFITS: readonly ['none', 'shrink', 'grow'];
export type Autofit = (typeof AUTOFITS)[number];
/** Google's labels for the three fitting modes (R09 A5). */
export declare const AUTOFIT_LABELS: Readonly<Record<Autofit, string>>;
export declare const VALIGNS: readonly ['top', 'middle', 'bottom'];
export type Valign = (typeof VALIGNS)[number];
/** Padding in px: one number for every side, or the four sides (gslides-parity SPEC-2 2.2.19). */
export type Padding = number | {
    top: number;
    right: number;
    bottom: number;
    left: number;
};
/** Drop shadow (gslides-parity SPEC-2 2.3.4): Google's five controls; defaults ink, 0.3, 45, 8, 12. */
export type Shadow = {
    color?: Color;
    opacity?: number;
    angle?: number;
    distance?: number;
    blur?: number;
};
export declare const SHADOW_DEFAULTS: {
    readonly color: 'ink';
    readonly opacity: 0.3;
    readonly angle: 45;
    readonly distance: 8;
    readonly blur: 12;
};
/** The four sides of a padding value. */
export declare function paddingSides(padding: Padding | undefined, fallback?: number): {
    top: number;
    right: number;
    bottom: number;
    left: number;
};
export type HeadingBlock = BlockBase & {
    type: 'heading';
    level: 'h1' | 'h2' | 'big' | 'title';
    text: Text;
    marginTop?: number;
    marginBottom?: 0 | 18;
    /** Overrides over the level's ladder step; absent keeps the grammar (typography.ts). */
    typography?: Typography;
    /** Text fitting; the content layouts write shrink on their placeholders (gslides-parity SPEC-2 0.41). */
    autofit?: Autofit;
    /** The text colour; the ink unless set (docs/archive/rounds/PRODUCT.md 4.1: a heading painted with the kit's Primary). */
    color?: Color;
};
export type ParagraphBlock = BlockBase & {
    type: 'paragraph';
    text: Text;
    role?: 'body' | 'lead' | 'cap';
    tone?: 'ink' | 'muted';
    measure?: 32 | 56 | number;
    marginTop?: number;
    typography?: Typography;
    autofit?: Autofit;
    /** The text colour; the role's ink unless set (docs/archive/rounds/PRODUCT.md 4.1). */
    color?: Color;
};
export declare const STROKE_WIDTHS: readonly [0, 1, 1.5, 2];
export type StrokeWidth = (typeof STROKE_WIDTHS)[number];
/** A bordered box with an optional text inside; the stroke is a hairline unless set. */
export type BoxBlock = BlockBase & {
    type: 'box';
    fill?: Color;
    stroke?: Color;
    /** 0 removes the border. */
    strokeWidth?: StrokeWidth;
    radius?: number;
    /** Padding in px, one number or four sides (gslides-parity SPEC-2 2.2.19); 16 unless set. */
    padding?: Padding;
    /** The box's height in a flow layout; on a freeform slide `pos.h` wins. */
    height?: number;
    text?: Text;
    typography?: Typography;
    /** The text color; the ink unless set. */
    color?: Color;
    /** The border's dash (gslides-parity SPEC-2 2.3.3). */
    dash?: Dash;
    valign?: Valign;
    shadow?: Shadow;
    autofit?: Autofit;
};
/**
 * Every shape id: the five legacy ids of the freeform round (rectangle, rounded, ellipse, line,
 * arrow), the 135 presets of shapes.ts by their ECMA name, and the five line kinds the parity
 * round two adds (elbow, curved, curve, polyline, scribble; gslides-parity SPEC-2 2.3, 2.4).
 */
export declare const SHAPE_KINDS: readonly string[];
export type ShapeKind = LegacyShapeId | ShapePresetId | LineKind;
/** One end of a connector attached to a shape's connection site (gslides-parity SPEC-2 2.4.7). */
export type ConnectEnd = {
    block: BlockId;
    site: number;
};
export type ShapeConnect = {
    start?: ConnectEnd;
    end?: ConnectEnd;
};
export declare const SHAPE_ORIENTATIONS: readonly ['horizontal', 'vertical', 'diagonal-down', 'diagonal-up'];
export type ShapeOrientation = (typeof SHAPE_ORIENTATIONS)[number];
export declare const ARROWHEADS: readonly ['end', 'start', 'both', 'none'];
export type Arrowheads = (typeof ARROWHEADS)[number];
/**
 * The axis an elbow or curved connector leaves its start and arrives at its end along (the polish
 * round, docs/archive/rounds/POLISH.md item 33): horizontal is the S of `bentConnector3` and `curvedConnector3`
 * as PowerPoint draws them unrotated; vertical is the same connector turned a quarter, the one a
 * site that faces up or down asks for. `horizontal-vertical` and `vertical-horizontal` are the L
 * of `bentConnector2` and `curvedConnector2`: the connector leaves along the first axis and
 * arrives along the second, which a start site facing a side and an end site facing up or down
 * ask for (the polish round's fix round; the verifier's item 27: the elbow from a turned shape's
 * bottom site arrived sideways at a top site). Absent reads horizontal, so a stored connector
 * draws as it did.
 */
export declare const CONNECTOR_AXES: readonly ['horizontal', 'vertical', 'horizontal-vertical', 'vertical-horizontal'];
export type ConnectorAxis = (typeof CONNECTOR_AXES)[number];
/** One leg's axis: what an S leaves and arrives along, and what each leg of an L runs along. */
export type ConnectorLegAxis = 'horizontal' | 'vertical';
/** The axis a connector leaves along and the one it arrives along, read from its `axis`; horizontal both when unset. */
export declare function connectorLegs(axis: ConnectorAxis | undefined): {
    leave: ConnectorLegAxis;
    arrive: ConnectorLegAxis;
};
export declare const SHAPE_STROKE_WIDTHS: readonly [1, 1.5, 2, 3, 4];
export type ShapeStrokeWidth = (typeof SHAPE_STROKE_WIDTHS)[number];
/**
 * A vector shape drawn as inline SVG filling its box: a rectangle, a rounded rectangle, an
 * ellipse, or a line or arrow along the box (horizontal through the middle by default, vertical,
 * or one of the two diagonals). A closed shape has no fill unless set and a hairline stroke; a
 * line or arrow is drawn in the ink.
 */
export type ShapeBlock = BlockBase & {
    type: 'shape';
    shape: ShapeKind;
    fill?: Color;
    stroke?: Color;
    width?: ShapeStrokeWidth;
    /** Corner radius of a rounded rectangle; 8 unless set. */
    radius?: number;
    /** Which ends of an arrow carry a head; `end` unless set. Ignored on the other shapes. */
    arrowheads?: Arrowheads;
    orientation?: ShapeOrientation;
    /** The shape's height in a flow layout; on a freeform slide `pos.h` wins. */
    height?: number;
    /** The text inside a closed shape (gslides-parity SPEC-2 2.2.17), multiline. */
    text?: Text;
    typography?: Typography;
    /** The text color; the ink unless set. */
    color?: Color;
    padding?: Padding;
    valign?: Valign;
    autofit?: Autofit;
    /** The preset's adjust values as fractions of 100000, in the definitions file's guide order (SPEC-2 2.3.2). */
    adjust?: number[];
    dash?: Dash;
    shadow?: Shadow;
    /** Where a connector bends, 0 to 1 along the box; 0.5 unless set (SPEC-2 2.4.1). */
    bend?: number;
    /** The axis a connector leaves and arrives along, or the pair of an L; horizontal unless set (docs/archive/rounds/POLISH.md item 33). */
    axis?: ConnectorAxis;
    /** The points of a curve, polyline or scribble as fractions of the box (SPEC-2 2.4.3). */
    points?: [number, number][];
    /** A curve or polyline closed on its first point, filled when `fill` is set. */
    closed?: true;
    /** The decorations at the ends of a line kind; absent reads `arrowheads` (SPEC-2 2.4.5). */
    lineStart?: LineEnd;
    lineEnd?: LineEnd;
    /** The shapes the ends of a connector are attached to (SPEC-2 2.4.7). */
    connect?: ShapeConnect;
};
/** A hairline: the sheet's 1 px rule in `hair` unless set, horizontal across its box or vertical down it. */
export type RuleBlock = BlockBase & {
    type: 'rule';
    orientation: 'horizontal' | 'vertical';
    /** Length in px in a flow layout; the slot width when absent. On a freeform slide the box decides. */
    length?: number;
    weight?: 1 | 1.5 | 2;
    color?: Color;
    dash?: Dash;
};
/** Word art's stroke (gslides-parity SPEC-2 2.2.16): the outline colour and width in px. */
export type TextOutline = {
    color: Color;
    width: 1 | 1.5 | 2;
};
export declare const TEXT_OUTLINE_WIDTHS: readonly [1, 1.5, 2];
/** A text box: one Text in the markup with typography and color over the body defaults. */
export type TextBlock = BlockBase & {
    type: 'text';
    text: Text;
    typography?: Typography;
    color?: Color;
    /** Word art: the stroke around the letters (gslides-parity SPEC-2 0.14). */
    outline?: TextOutline;
    valign?: Valign;
    padding?: Padding;
    shadow?: Shadow;
    autofit?: Autofit;
};
export declare const ICON_BLOCK_SIZES: readonly [16, 20, 24, 32, 48, 64, 96];
export type IconBlockSize = (typeof ICON_BLOCK_SIZES)[number];
/** One sprite glyph on its own, at a stated size, in a palette color (the ink unless set). */
export type IconBlock = BlockBase & {
    type: 'icon';
    name: IconName;
    size?: IconBlockSize;
    color?: Color;
    shadow?: Shadow;
};
/** 15 px titanium, plate only (head:65; OPENERS.md). */
export type CreditBlock = BlockBase & {
    type: 'credit';
    text: Text;
};
export type RowsBlock = BlockBase & {
    type: 'rows';
    key: 90 | 120 | 150 | 180 | 190 | 200 | 220 | 240 | 250 | 300;
    tight?: boolean;
    links?: boolean;
    minRowHeight?: number;
    items: RowItem[];
};
/**
 * `numbered` draws a tabular numeral in the key position where the icon sits (gslides-parity SPEC
 * 7.2.6) and keeps that rendering; `marker` and `preset` draw Google's glyph bullets or numerals per
 * item level instead of the ruled list (SPEC-2 2.2.12, 0.59). Absent, the list is ruled.
 */
export type PlainBlock = BlockBase & {
    type: 'plain';
    size?: 24 | 22 | 20;
    numbered?: true;
    marker?: ListMarker;
    preset?: BulletPreset | NumberPreset;
    /** The list's own look over the theme's 24 px rows: the heading's level Bulleted list on a title carries (the polish round's fix round 3, B5's R20; apps/cli store-actions.ts listTypographyOf). */
    typography?: Typography;
    items: PlainItem[];
};
export type RefsBlock = BlockBase & {
    type: 'refs';
    items: Text[];
};
export type SayBlock = BlockBase & {
    type: 'say';
    items: {
        quote: Text;
        note?: Text;
        no?: true;
    }[];
};
/** The marker is derived from value (DECK-GRAMMAR.md:61). */
export type ScalesBlock = BlockBase & {
    type: 'scales';
    centerTick?: boolean;
    items: {
        left: Text;
        right: Text;
        value: number;
    }[];
};
export type SpecBlock = BlockBase & {
    type: 'spec';
    weights: (300 | 400 | 500 | 600 | 700 | 800)[];
    sample: string;
    textRow?: Text;
};
export type LangBlock = BlockBase & {
    type: 'lang';
    items: {
        script: 'latin' | 'ja' | 'zh' | 'ko' | 'ar' | 'hi' | string;
        text: string;
        label: string;
    }[];
};
export type LadderBlock = BlockBase & {
    type: 'ladder';
    rows: {
        size: number;
        label: string;
    }[];
    valueWidth?: 200 | 320;
};
export type SwatchesBlock = BlockBase & {
    type: 'swatches';
    items: {
        name: string;
        value: string;
        plate: 'ink' | 'raised' | 'ti' | 'paper' | 'outline';
    }[];
};
/** Google's crop offsets as fractions of the picture (gslides-parity SPEC-2 2.5.1). */
export type ShotTrim = {
    left: number;
    right: number;
    top: number;
    bottom: number;
};
/** Transparency 0 to 1, brightness and contrast -1 to 1 (SPEC-2 2.5.3). */
export type ShotAdjust = {
    transparency?: number;
    brightness?: number;
    contrast?: number;
};
/**
 * The picture's border weights in px (SPEC-2 2.5.5; docs/archive/rounds/POLISH.md 2.5 item 44: Google's list),
 * one list for the toolbar's picker, the panel and the schema.
 */
export declare const SHOT_FRAME_WEIGHTS: readonly [1, 1.5, 2, 3, 4, 8, 12];
export type ShotFrameWeight = (typeof SHOT_FRAME_WEIGHTS)[number];
/** The picture's border (SPEC-2 2.5.5); `border: true` stays the hairline frame. */
export type ShotFrame = {
    weight?: ShotFrameWeight;
    color?: Color;
    dash?: Dash;
};
export type ShotBlock = BlockBase & {
    type: 'shot';
    asset: AssetId;
    fit?: 'width' | 'fit';
    aspect?: string;
    crop?: 'top' | 'center';
    caption?: Text;
    captionSize?: 16 | 15;
    width?: number;
    border?: boolean;
    trim?: ShotTrim;
    /** A closed shape preset the picture is clipped to (SPEC-2 2.5.2). */
    mask?: string;
    adjust?: ShotAdjust;
    frame?: ShotFrame;
    shadow?: Shadow;
    /** The deck's two tone screen over the continuous source, non destructive (gslides-parity SPEC-3 10.1). */
    dither?: PictureDither;
};
/**
 * The picture object (gslides-parity SPEC-2 2.6.4, 0.71): a photograph as an object on a canvas
 * slide, drawn as the picture kinds draw theirs (object-fit cover, the theme's twins, the material
 * recipe when the asset is a material) and taking the picture tools of a shot; a converted picture
 * kind's photograph, or what Change background > Choose image inserts at the bottom of the stack.
 * `side` is the plate side a material recipe composes for, written by the conversion and left
 * unset by Choose image (0.105). A shot is a figure with a caption and a frame; a picture is not.
 */
export type PictureBlock = BlockBase & {
    type: 'picture';
    asset: AssetId;
    position?: 'center' | 'top' | 'bottom';
    trim?: ShotTrim;
    mask?: string;
    adjust?: ShotAdjust;
    frame?: ShotFrame;
    shadow?: Shadow;
    /** The deck's two tone screen over the continuous source, non destructive (gslides-parity SPEC-3 10.1). */
    dither?: PictureDither;
    side?: 'lower-left' | 'lower-right' | 'upper-left';
};
export type PairBlock = BlockBase & {
    type: 'pair';
    ratio?: '1/1' | {
        left: number;
        right: number;
    };
    gap?: 28 | 40;
    captionSize?: 16 | 15;
    figures: {
        assets: AssetId[];
        caption?: Text;
    }[];
};
export type TilesBlock = BlockBase & {
    type: 'tiles';
    columns: 4 | 5 | 6;
    aspect: '16/9' | '16/10' | '1/1';
    labelSize?: 15 | 20;
    items: {
        asset?: AssetId;
        label?: Text;
        sub?: Text;
        marker?: true;
    }[];
    more?: Text;
};
export type DetailsBlock = BlockBase & {
    type: 'details';
    columns: 3;
    rowHeights?: number[];
    items: {
        asset: AssetId;
        caption?: Text;
    }[];
};
export type BoardBlock = BlockBase & {
    type: 'board';
    columns: [128, 250, 200, 'fr'];
    rows: {
        asset?: AssetId;
        name: Text;
        address?: string;
        state: Icon;
        note: Text;
    }[];
};
/**
 * The declared figure grid that retires the last escapes (SPEC 4.2, M5): `tracks` is the CSS grid
 * template, `gap` the gap in px, `justify` the track distribution when the tracks are narrower
 * than the slot (s25:8), `align` the cross-axis alignment of the cells (s67:5, s83:5), and each
 * cell holds blocks and may span columns. A composite with a `caption` renders as a figure with a
 * figcaption at 16 or 15 px (s67:6, s84:16), the form of the shot and pair figures.
 */
export type CompositeBlock = BlockBase & {
    type: 'composite';
    tracks: string;
    gap?: number;
    justify?: 'start' | 'space-between';
    align?: 'start' | 'center' | 'end' | 'stretch';
    caption?: Text;
    captionSize?: 16 | 15;
    cells: {
        blocks: Block[];
        span?: number;
    }[];
};
export type PanelBlock = BlockBase & {
    type: 'panel';
    code: string;
    size?: 17 | 15;
    pre?: boolean;
    term?: boolean;
    marks?: true;
};
export type DiaBlock = BlockBase & {
    type: 'dia';
    fit: 'slot' | {
        viewBox: [number, number, number, number];
    };
    data?: Diagram;
    svg?: string;
    alt: string;
};
export type DitherBlock = BlockBase & {
    type: 'dither';
    height: 220;
    ramp: 'linear-x';
    border?: true;
    alt: string;
};
/** The standalone GT mark. */
export type MarkBlock = BlockBase & {
    type: 'mark';
    w: number;
    h: number;
};
/** The compression specimen (slide 17). */
export type MarkSizesBlock = BlockBase & {
    type: 'markSizes';
    sizes: number[];
};
/** The 4 by 4 Bayer table (slide 26). */
export type MatrixBlock = BlockBase & {
    type: 'matrix';
    cells: number[][];
    caption?: Text;
};
/**
 * Fixed-white plates for external logos (slide 14). An item shows either a logo capture (`asset`)
 * or the GT mark (`mark`): slide 14 places the mark beside two logo captures on the same plates,
 * so the importer and renderer need both forms (import report, deviation 1 from SPEC 4.2).
 */
export type LogoPlatesBlock = BlockBase & {
    type: 'logoPlates';
    items: {
        asset?: AssetId;
        mark?: true;
        name: Text;
    }[];
};
/**
 * The escape hatch: flagged by lint, raster on export. `htmlSanitized` is set by the sanitizer
 * (gslides-parity SPEC-3 8.4: DOMPurify at write time through `applyWrite`, the bundle importer
 * and the `html/sanitize` fix rule); a legacy block without it is flagged by the linter until the
 * rule runs.
 */
export type HtmlBlock = BlockBase & {
    type: 'html';
    css: string;
    html: string;
    note: string;
    htmlSanitized?: true;
};
/** Google's table as a grid of Text cells in the .rows idiom (gslides-parity SPEC 7.3; blocks/table.ts). */
export type TableBlock = BlockBase & TableFields & {
    shadow?: Shadow;
};
/** Google's chart as data drawn in the diagram grammar (gslides-parity SPEC-2 2.8; blocks/chart.ts). */
export type ChartBlock = BlockBase & ChartFields & {
    shadow?: Shadow;
};
export type Block = HeadingBlock | ParagraphBlock | CreditBlock | RowsBlock | PlainBlock | RefsBlock | SayBlock | ScalesBlock | SpecBlock | LangBlock | LadderBlock | SwatchesBlock | ShotBlock | PairBlock | TilesBlock | DetailsBlock | BoardBlock | CompositeBlock | PanelBlock | DiaBlock | DitherBlock | MarkBlock | MarkSizesBlock | MatrixBlock | LogoPlatesBlock | MaterialBlock | BoxBlock | ShapeBlock | RuleBlock | TextBlock | IconBlock | TableBlock | ChartBlock | PictureBlock | HtmlBlock;
export type BlockType = Block['type'];
/** The block of one type, for renderers and mappers that switch on `type`. */
export type BlockOf<T extends BlockType> = Extract<Block, {
    type: T;
}>;
export declare const BLOCK_TYPES: readonly ["heading", "paragraph", "credit", "rows", "plain", "refs", "say", "scales", "spec", "lang", "ladder", "swatches", "shot", "pair", "tiles", "details", "board", "composite", "panel", "dia", "dither", "mark", "markSizes", "matrix", "logoPlates", "material", "box", "shape", "rule", "text", "icon", "table", "chart", "picture", "html"];
/** The primitive block types the freeform round added (docs/freeform.md). */
export declare const PRIMITIVE_BLOCK_TYPES: readonly ['box', 'shape', 'rule', 'text', 'icon'];
export declare const iconSchema: z.ZodObject<{
    name: z.ZodEnum<{
        "adjustments-horizontal": "adjustments-horizontal";
        "archive-box": "archive-box";
        "arrow-down-tray": "arrow-down-tray";
        "arrow-right": "arrow-right";
        "arrow-top-right-on-square": "arrow-top-right-on-square";
        "arrow-up": "arrow-up";
        "arrows-right-left": "arrows-right-left";
        "arrows-up-down": "arrows-up-down";
        "bars-3": "bars-3";
        "bars-3-bottom-left": "bars-3-bottom-left";
        "bars-3-bottom-right": "bars-3-bottom-right";
        "bars-3-center-left": "bars-3-center-left";
        beaker: "beaker";
        bell: "bell";
        bolt: "bolt";
        "book-open": "book-open";
        briefcase: "briefcase";
        "building-office-2": "building-office-2";
        "chat-bubble-left-right": "chat-bubble-left-right";
        "check-badge": "check-badge";
        "check-circle": "check-circle";
        "clipboard-document-check": "clipboard-document-check";
        clock: "clock";
        "code-bracket": "code-bracket";
        "cog-6-tooth": "cog-6-tooth";
        "command-line": "command-line";
        cube: "cube";
        "cursor-arrow-rays": "cursor-arrow-rays";
        "device-phone-mobile": "device-phone-mobile";
        "document-text": "document-text";
        envelope: "envelope";
        "exclamation-circle": "exclamation-circle";
        eye: "eye";
        "eye-slash": "eye-slash";
        "finger-print": "finger-print";
        folder: "folder";
        "globe-alt": "globe-alt";
        "gt-mark": "gt-mark";
        home: "home";
        identification: "identification";
        inbox: "inbox";
        key: "key";
        language: "language";
        "list-bullet": "list-bullet";
        "lock-closed": "lock-closed";
        "lock-open": "lock-open";
        "magnifying-glass": "magnifying-glass";
        map: "map";
        newspaper: "newspaper";
        "paint-brush": "paint-brush";
        "pause-circle": "pause-circle";
        "pencil-square": "pencil-square";
        photo: "photo";
        play: "play";
        plus: "plus";
        "presentation-chart-bar": "presentation-chart-bar";
        "rectangle-stack": "rectangle-stack";
        "rocket-launch": "rocket-launch";
        scale: "scale";
        server: "server";
        signal: "signal";
        sparkles: "sparkles";
        "squares-2x2": "squares-2x2";
        star: "star";
        swatch: "swatch";
        "table-cells": "table-cells";
        tag: "tag";
        "user-circle": "user-circle";
        "user-group": "user-group";
        "view-columns": "view-columns";
        "wrench-screwdriver": "wrench-screwdriver";
        "x-circle": "x-circle";
    }>;
    color: z.ZodOptional<z.ZodEnum<{
        info: "info";
        no: "no";
        ok: "ok";
        warn: "warn";
    }>>;
}, z.core.$strict>;
export declare const rowItemSchema: z.ZodObject<{
    key: z.ZodString;
    icon: z.ZodOptional<z.ZodObject<{
        name: z.ZodEnum<{
            "adjustments-horizontal": "adjustments-horizontal";
            "archive-box": "archive-box";
            "arrow-down-tray": "arrow-down-tray";
            "arrow-right": "arrow-right";
            "arrow-top-right-on-square": "arrow-top-right-on-square";
            "arrow-up": "arrow-up";
            "arrows-right-left": "arrows-right-left";
            "arrows-up-down": "arrows-up-down";
            "bars-3": "bars-3";
            "bars-3-bottom-left": "bars-3-bottom-left";
            "bars-3-bottom-right": "bars-3-bottom-right";
            "bars-3-center-left": "bars-3-center-left";
            beaker: "beaker";
            bell: "bell";
            bolt: "bolt";
            "book-open": "book-open";
            briefcase: "briefcase";
            "building-office-2": "building-office-2";
            "chat-bubble-left-right": "chat-bubble-left-right";
            "check-badge": "check-badge";
            "check-circle": "check-circle";
            "clipboard-document-check": "clipboard-document-check";
            clock: "clock";
            "code-bracket": "code-bracket";
            "cog-6-tooth": "cog-6-tooth";
            "command-line": "command-line";
            cube: "cube";
            "cursor-arrow-rays": "cursor-arrow-rays";
            "device-phone-mobile": "device-phone-mobile";
            "document-text": "document-text";
            envelope: "envelope";
            "exclamation-circle": "exclamation-circle";
            eye: "eye";
            "eye-slash": "eye-slash";
            "finger-print": "finger-print";
            folder: "folder";
            "globe-alt": "globe-alt";
            "gt-mark": "gt-mark";
            home: "home";
            identification: "identification";
            inbox: "inbox";
            key: "key";
            language: "language";
            "list-bullet": "list-bullet";
            "lock-closed": "lock-closed";
            "lock-open": "lock-open";
            "magnifying-glass": "magnifying-glass";
            map: "map";
            newspaper: "newspaper";
            "paint-brush": "paint-brush";
            "pause-circle": "pause-circle";
            "pencil-square": "pencil-square";
            photo: "photo";
            play: "play";
            plus: "plus";
            "presentation-chart-bar": "presentation-chart-bar";
            "rectangle-stack": "rectangle-stack";
            "rocket-launch": "rocket-launch";
            scale: "scale";
            server: "server";
            signal: "signal";
            sparkles: "sparkles";
            "squares-2x2": "squares-2x2";
            star: "star";
            swatch: "swatch";
            "table-cells": "table-cells";
            tag: "tag";
            "user-circle": "user-circle";
            "user-group": "user-group";
            "view-columns": "view-columns";
            "wrench-screwdriver": "wrench-screwdriver";
            "x-circle": "x-circle";
        }>;
        color: z.ZodOptional<z.ZodEnum<{
            info: "info";
            no: "no";
            ok: "ok";
            warn: "warn";
        }>>;
    }, z.core.$strict>>;
    value: z.ZodString;
    ext: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strict>;
export declare const plainItemSchema: z.ZodObject<{
    text: z.ZodString;
    icon: z.ZodOptional<z.ZodObject<{
        name: z.ZodEnum<{
            "adjustments-horizontal": "adjustments-horizontal";
            "archive-box": "archive-box";
            "arrow-down-tray": "arrow-down-tray";
            "arrow-right": "arrow-right";
            "arrow-top-right-on-square": "arrow-top-right-on-square";
            "arrow-up": "arrow-up";
            "arrows-right-left": "arrows-right-left";
            "arrows-up-down": "arrows-up-down";
            "bars-3": "bars-3";
            "bars-3-bottom-left": "bars-3-bottom-left";
            "bars-3-bottom-right": "bars-3-bottom-right";
            "bars-3-center-left": "bars-3-center-left";
            beaker: "beaker";
            bell: "bell";
            bolt: "bolt";
            "book-open": "book-open";
            briefcase: "briefcase";
            "building-office-2": "building-office-2";
            "chat-bubble-left-right": "chat-bubble-left-right";
            "check-badge": "check-badge";
            "check-circle": "check-circle";
            "clipboard-document-check": "clipboard-document-check";
            clock: "clock";
            "code-bracket": "code-bracket";
            "cog-6-tooth": "cog-6-tooth";
            "command-line": "command-line";
            cube: "cube";
            "cursor-arrow-rays": "cursor-arrow-rays";
            "device-phone-mobile": "device-phone-mobile";
            "document-text": "document-text";
            envelope: "envelope";
            "exclamation-circle": "exclamation-circle";
            eye: "eye";
            "eye-slash": "eye-slash";
            "finger-print": "finger-print";
            folder: "folder";
            "globe-alt": "globe-alt";
            "gt-mark": "gt-mark";
            home: "home";
            identification: "identification";
            inbox: "inbox";
            key: "key";
            language: "language";
            "list-bullet": "list-bullet";
            "lock-closed": "lock-closed";
            "lock-open": "lock-open";
            "magnifying-glass": "magnifying-glass";
            map: "map";
            newspaper: "newspaper";
            "paint-brush": "paint-brush";
            "pause-circle": "pause-circle";
            "pencil-square": "pencil-square";
            photo: "photo";
            play: "play";
            plus: "plus";
            "presentation-chart-bar": "presentation-chart-bar";
            "rectangle-stack": "rectangle-stack";
            "rocket-launch": "rocket-launch";
            scale: "scale";
            server: "server";
            signal: "signal";
            sparkles: "sparkles";
            "squares-2x2": "squares-2x2";
            star: "star";
            swatch: "swatch";
            "table-cells": "table-cells";
            tag: "tag";
            "user-circle": "user-circle";
            "user-group": "user-group";
            "view-columns": "view-columns";
            "wrench-screwdriver": "wrench-screwdriver";
            "x-circle": "x-circle";
        }>;
        color: z.ZodOptional<z.ZodEnum<{
            info: "info";
            no: "no";
            ok: "ok";
            warn: "warn";
        }>>;
    }, z.core.$strict>>;
    no: z.ZodOptional<z.ZodLiteral<true>>;
    level: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const diagramSchema: z.ZodObject<{
    w: z.ZodNumber;
    h: z.ZodNumber;
    lines: z.ZodArray<z.ZodObject<{
        x1: z.ZodNumber;
        y1: z.ZodNumber;
        x2: z.ZodNumber;
        y2: z.ZodNumber;
        stroke: z.ZodEnum<{
            hair: "hair";
            ink: "ink";
            mid: "mid";
        }>;
        width: z.ZodOptional<z.ZodLiteral<1 | 1.5>>;
    }, z.core.$strict>>;
    rects: z.ZodArray<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        fill: z.ZodEnum<{
            ink: "ink";
            none: "none";
            paper: "paper";
            plate: "plate";
        }>;
        stroke: z.ZodOptional<z.ZodEnum<{
            hair: "hair";
            ink: "ink";
            mid: "mid";
        }>>;
        opacity: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    markers: z.ZodArray<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
    }, z.core.$strict>>;
    texts: z.ZodArray<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        text: z.ZodString;
        size: z.ZodLiteral<18 | 20 | 26>;
        anchor: z.ZodOptional<z.ZodEnum<{
            end: "end";
            middle: "middle";
            start: "start";
        }>>;
    }, z.core.$strict>>;
    icons: z.ZodArray<z.ZodObject<{
        name: z.ZodEnum<{
            "adjustments-horizontal": "adjustments-horizontal";
            "archive-box": "archive-box";
            "arrow-down-tray": "arrow-down-tray";
            "arrow-right": "arrow-right";
            "arrow-top-right-on-square": "arrow-top-right-on-square";
            "arrow-up": "arrow-up";
            "arrows-right-left": "arrows-right-left";
            "arrows-up-down": "arrows-up-down";
            "bars-3": "bars-3";
            "bars-3-bottom-left": "bars-3-bottom-left";
            "bars-3-bottom-right": "bars-3-bottom-right";
            "bars-3-center-left": "bars-3-center-left";
            beaker: "beaker";
            bell: "bell";
            bolt: "bolt";
            "book-open": "book-open";
            briefcase: "briefcase";
            "building-office-2": "building-office-2";
            "chat-bubble-left-right": "chat-bubble-left-right";
            "check-badge": "check-badge";
            "check-circle": "check-circle";
            "clipboard-document-check": "clipboard-document-check";
            clock: "clock";
            "code-bracket": "code-bracket";
            "cog-6-tooth": "cog-6-tooth";
            "command-line": "command-line";
            cube: "cube";
            "cursor-arrow-rays": "cursor-arrow-rays";
            "device-phone-mobile": "device-phone-mobile";
            "document-text": "document-text";
            envelope: "envelope";
            "exclamation-circle": "exclamation-circle";
            eye: "eye";
            "eye-slash": "eye-slash";
            "finger-print": "finger-print";
            folder: "folder";
            "globe-alt": "globe-alt";
            "gt-mark": "gt-mark";
            home: "home";
            identification: "identification";
            inbox: "inbox";
            key: "key";
            language: "language";
            "list-bullet": "list-bullet";
            "lock-closed": "lock-closed";
            "lock-open": "lock-open";
            "magnifying-glass": "magnifying-glass";
            map: "map";
            newspaper: "newspaper";
            "paint-brush": "paint-brush";
            "pause-circle": "pause-circle";
            "pencil-square": "pencil-square";
            photo: "photo";
            play: "play";
            plus: "plus";
            "presentation-chart-bar": "presentation-chart-bar";
            "rectangle-stack": "rectangle-stack";
            "rocket-launch": "rocket-launch";
            scale: "scale";
            server: "server";
            signal: "signal";
            sparkles: "sparkles";
            "squares-2x2": "squares-2x2";
            star: "star";
            swatch: "swatch";
            "table-cells": "table-cells";
            tag: "tag";
            "user-circle": "user-circle";
            "user-group": "user-group";
            "view-columns": "view-columns";
            "wrench-screwdriver": "wrench-screwdriver";
            "x-circle": "x-circle";
        }>;
        x: z.ZodNumber;
        y: z.ZodNumber;
        size: z.ZodLiteral<20 | 24>;
        color: z.ZodOptional<z.ZodEnum<{
            info: "info";
            no: "no";
            ok: "ok";
            warn: "warn";
        }>>;
    }, z.core.$strict>>;
    marks: z.ZodArray<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        iso: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>>;
    polygons: z.ZodOptional<z.ZodArray<z.ZodObject<{
        points: z.ZodArray<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
        fill: z.ZodEnum<{
            ink: "ink";
            none: "none";
            paper: "paper";
            plate: "plate";
        }>;
        opacity: z.ZodOptional<z.ZodNumber>;
        stroke: z.ZodOptional<z.ZodEnum<{
            hair: "hair";
            ink: "ink";
            mid: "mid";
        }>>;
        width: z.ZodOptional<z.ZodLiteral<1 | 1.5>>;
    }, z.core.$strict>>>;
}, z.core.$strict>;
export declare const shadowSchema: z.ZodObject<{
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
    opacity: z.ZodOptional<z.ZodNumber>;
    angle: z.ZodOptional<z.ZodNumber>;
    distance: z.ZodOptional<z.ZodNumber>;
    blur: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
/**
 * An asset id, or `''` for a figure whose picture is not chosen yet: a layout's figure inserts
 * the empty reference, the editor draws a dashed plate reading "Click to add a picture" in its
 * place, every other surface draws nothing, and the validator skips the reference check
 * (gslides-parity SPEC 5.2, the figure layouts).
 */
export declare const EMPTY_ASSET_REF = "";
export declare const headingBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"heading">;
    level: z.ZodEnum<{
        big: "big";
        h1: "h1";
        h2: "h2";
        title: "title";
    }>;
    text: z.ZodString;
    marginTop: z.ZodOptional<z.ZodNumber>;
    marginBottom: z.ZodOptional<z.ZodLiteral<0 | 18>>;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
    autofit: z.ZodOptional<z.ZodEnum<{
        grow: "grow";
        none: "none";
        shrink: "shrink";
    }>>;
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
}, z.core.$strict>;
export declare const paragraphBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"paragraph">;
    text: z.ZodString;
    role: z.ZodOptional<z.ZodEnum<{
        body: "body";
        cap: "cap";
        lead: "lead";
    }>>;
    tone: z.ZodOptional<z.ZodEnum<{
        ink: "ink";
        muted: "muted";
    }>>;
    measure: z.ZodOptional<z.ZodNumber>;
    marginTop: z.ZodOptional<z.ZodNumber>;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
    autofit: z.ZodOptional<z.ZodEnum<{
        grow: "grow";
        none: "none";
        shrink: "shrink";
    }>>;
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
}, z.core.$strict>;
export declare const creditBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"credit">;
    text: z.ZodString;
}, z.core.$strict>;
export declare const ROWS_KEY_SNAP: readonly [90, 120, 150, 180, 190, 200, 220, 240, 250, 300];
export declare const rowsBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"rows">;
    key: z.ZodLiteral<90 | 120 | 150 | 180 | 190 | 200 | 220 | 240 | 250 | 300>;
    tight: z.ZodOptional<z.ZodBoolean>;
    links: z.ZodOptional<z.ZodBoolean>;
    minRowHeight: z.ZodOptional<z.ZodNumber>;
    items: z.ZodArray<z.ZodObject<{
        key: z.ZodString;
        icon: z.ZodOptional<z.ZodObject<{
            name: z.ZodEnum<{
                "adjustments-horizontal": "adjustments-horizontal";
                "archive-box": "archive-box";
                "arrow-down-tray": "arrow-down-tray";
                "arrow-right": "arrow-right";
                "arrow-top-right-on-square": "arrow-top-right-on-square";
                "arrow-up": "arrow-up";
                "arrows-right-left": "arrows-right-left";
                "arrows-up-down": "arrows-up-down";
                "bars-3": "bars-3";
                "bars-3-bottom-left": "bars-3-bottom-left";
                "bars-3-bottom-right": "bars-3-bottom-right";
                "bars-3-center-left": "bars-3-center-left";
                beaker: "beaker";
                bell: "bell";
                bolt: "bolt";
                "book-open": "book-open";
                briefcase: "briefcase";
                "building-office-2": "building-office-2";
                "chat-bubble-left-right": "chat-bubble-left-right";
                "check-badge": "check-badge";
                "check-circle": "check-circle";
                "clipboard-document-check": "clipboard-document-check";
                clock: "clock";
                "code-bracket": "code-bracket";
                "cog-6-tooth": "cog-6-tooth";
                "command-line": "command-line";
                cube: "cube";
                "cursor-arrow-rays": "cursor-arrow-rays";
                "device-phone-mobile": "device-phone-mobile";
                "document-text": "document-text";
                envelope: "envelope";
                "exclamation-circle": "exclamation-circle";
                eye: "eye";
                "eye-slash": "eye-slash";
                "finger-print": "finger-print";
                folder: "folder";
                "globe-alt": "globe-alt";
                "gt-mark": "gt-mark";
                home: "home";
                identification: "identification";
                inbox: "inbox";
                key: "key";
                language: "language";
                "list-bullet": "list-bullet";
                "lock-closed": "lock-closed";
                "lock-open": "lock-open";
                "magnifying-glass": "magnifying-glass";
                map: "map";
                newspaper: "newspaper";
                "paint-brush": "paint-brush";
                "pause-circle": "pause-circle";
                "pencil-square": "pencil-square";
                photo: "photo";
                play: "play";
                plus: "plus";
                "presentation-chart-bar": "presentation-chart-bar";
                "rectangle-stack": "rectangle-stack";
                "rocket-launch": "rocket-launch";
                scale: "scale";
                server: "server";
                signal: "signal";
                sparkles: "sparkles";
                "squares-2x2": "squares-2x2";
                star: "star";
                swatch: "swatch";
                "table-cells": "table-cells";
                tag: "tag";
                "user-circle": "user-circle";
                "user-group": "user-group";
                "view-columns": "view-columns";
                "wrench-screwdriver": "wrench-screwdriver";
                "x-circle": "x-circle";
            }>;
            color: z.ZodOptional<z.ZodEnum<{
                info: "info";
                no: "no";
                ok: "ok";
                warn: "warn";
            }>>;
        }, z.core.$strict>>;
        value: z.ZodString;
        ext: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const plainBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"plain">;
    size: z.ZodOptional<z.ZodLiteral<20 | 22 | 24>>;
    numbered: z.ZodOptional<z.ZodLiteral<true>>;
    marker: z.ZodOptional<z.ZodEnum<{
        bullet: "bullet";
        number: "number";
        rule: "rule";
    }>>;
    preset: z.ZodOptional<z.ZodEnum<{
        "arrow-diamond-disc": "arrow-diamond-disc";
        "arrow3d-circle-square": "arrow3d-circle-square";
        checkbox: "checkbox";
        "diamond-circle-square": "diamond-circle-square";
        "diamondx-arrow3d-square": "diamondx-arrow3d-square";
        "diamondx-hollowdiamond-square": "diamondx-hollowdiamond-square";
        "digit-alpha-roman": "digit-alpha-roman";
        "digit-alpha-roman-parens": "digit-alpha-roman-parens";
        "digit-nested": "digit-nested";
        "disc-circle-square": "disc-circle-square";
        "lefttriangle-diamond-disc": "lefttriangle-diamond-disc";
        "star-circle-square": "star-circle-square";
        "upperalpha-alpha-roman": "upperalpha-alpha-roman";
        "upperroman-upperalpha-digit": "upperroman-upperalpha-digit";
        "zerodigit-alpha-roman": "zerodigit-alpha-roman";
    }>>;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
    items: z.ZodArray<z.ZodObject<{
        text: z.ZodString;
        icon: z.ZodOptional<z.ZodObject<{
            name: z.ZodEnum<{
                "adjustments-horizontal": "adjustments-horizontal";
                "archive-box": "archive-box";
                "arrow-down-tray": "arrow-down-tray";
                "arrow-right": "arrow-right";
                "arrow-top-right-on-square": "arrow-top-right-on-square";
                "arrow-up": "arrow-up";
                "arrows-right-left": "arrows-right-left";
                "arrows-up-down": "arrows-up-down";
                "bars-3": "bars-3";
                "bars-3-bottom-left": "bars-3-bottom-left";
                "bars-3-bottom-right": "bars-3-bottom-right";
                "bars-3-center-left": "bars-3-center-left";
                beaker: "beaker";
                bell: "bell";
                bolt: "bolt";
                "book-open": "book-open";
                briefcase: "briefcase";
                "building-office-2": "building-office-2";
                "chat-bubble-left-right": "chat-bubble-left-right";
                "check-badge": "check-badge";
                "check-circle": "check-circle";
                "clipboard-document-check": "clipboard-document-check";
                clock: "clock";
                "code-bracket": "code-bracket";
                "cog-6-tooth": "cog-6-tooth";
                "command-line": "command-line";
                cube: "cube";
                "cursor-arrow-rays": "cursor-arrow-rays";
                "device-phone-mobile": "device-phone-mobile";
                "document-text": "document-text";
                envelope: "envelope";
                "exclamation-circle": "exclamation-circle";
                eye: "eye";
                "eye-slash": "eye-slash";
                "finger-print": "finger-print";
                folder: "folder";
                "globe-alt": "globe-alt";
                "gt-mark": "gt-mark";
                home: "home";
                identification: "identification";
                inbox: "inbox";
                key: "key";
                language: "language";
                "list-bullet": "list-bullet";
                "lock-closed": "lock-closed";
                "lock-open": "lock-open";
                "magnifying-glass": "magnifying-glass";
                map: "map";
                newspaper: "newspaper";
                "paint-brush": "paint-brush";
                "pause-circle": "pause-circle";
                "pencil-square": "pencil-square";
                photo: "photo";
                play: "play";
                plus: "plus";
                "presentation-chart-bar": "presentation-chart-bar";
                "rectangle-stack": "rectangle-stack";
                "rocket-launch": "rocket-launch";
                scale: "scale";
                server: "server";
                signal: "signal";
                sparkles: "sparkles";
                "squares-2x2": "squares-2x2";
                star: "star";
                swatch: "swatch";
                "table-cells": "table-cells";
                tag: "tag";
                "user-circle": "user-circle";
                "user-group": "user-group";
                "view-columns": "view-columns";
                "wrench-screwdriver": "wrench-screwdriver";
                "x-circle": "x-circle";
            }>;
            color: z.ZodOptional<z.ZodEnum<{
                info: "info";
                no: "no";
                ok: "ok";
                warn: "warn";
            }>>;
        }, z.core.$strict>>;
        no: z.ZodOptional<z.ZodLiteral<true>>;
        level: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const refsBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"refs">;
    items: z.ZodArray<z.ZodString>;
}, z.core.$strict>;
export declare const sayBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"say">;
    items: z.ZodArray<z.ZodObject<{
        quote: z.ZodString;
        note: z.ZodOptional<z.ZodString>;
        no: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const scalesBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"scales">;
    centerTick: z.ZodOptional<z.ZodBoolean>;
    items: z.ZodArray<z.ZodObject<{
        left: z.ZodString;
        right: z.ZodString;
        value: z.ZodNumber;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const SPEC_WEIGHTS: readonly [300, 400, 500, 600, 700, 800];
export declare const specBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"spec">;
    weights: z.ZodArray<z.ZodLiteral<300 | 400 | 500 | 600 | 700 | 800>>;
    sample: z.ZodString;
    textRow: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const LANG_SCRIPTS: readonly ['latin', 'ja', 'zh', 'ko', 'ar', 'hi'];
export declare const langBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"lang">;
    items: z.ZodArray<z.ZodObject<{
        script: z.ZodString;
        text: z.ZodString;
        label: z.ZodString;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const ladderBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"ladder">;
    rows: z.ZodArray<z.ZodObject<{
        size: z.ZodNumber;
        label: z.ZodString;
    }, z.core.$strict>>;
    valueWidth: z.ZodOptional<z.ZodLiteral<200 | 320>>;
}, z.core.$strict>;
export declare const SWATCH_PLATES: readonly ['ink', 'raised', 'ti', 'paper', 'outline'];
export declare const swatchesBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"swatches">;
    items: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        value: z.ZodString;
        plate: z.ZodEnum<{
            ink: "ink";
            outline: "outline";
            paper: "paper";
            raised: "raised";
            ti: "ti";
        }>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const shotBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    trim: z.ZodOptional<z.ZodObject<{
        left: z.ZodNumber;
        right: z.ZodNumber;
        top: z.ZodNumber;
        bottom: z.ZodNumber;
    }, z.core.$strict>>;
    mask: z.ZodOptional<z.ZodString>;
    adjust: z.ZodOptional<z.ZodObject<{
        transparency: z.ZodOptional<z.ZodNumber>;
        brightness: z.ZodOptional<z.ZodNumber>;
        contrast: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    frame: z.ZodOptional<z.ZodObject<{
        weight: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2 | 3 | 4 | 8 | 12>>;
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
        dash: z.ZodOptional<z.ZodEnum<{
            dash: "dash";
            dashDot: "dashDot";
            dot: "dot";
            longDash: "longDash";
            longDashDot: "longDashDot";
            solid: "solid";
        }>>;
    }, z.core.$strict>>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    dither: z.ZodOptional<z.ZodObject<{
        pattern: z.ZodEnum<{
            bayer4: "bayer4";
            bayer8: "bayer8";
            blue64: "blue64";
            halftone: "halftone";
            random: "random";
        }>;
        tone: z.ZodOptional<z.ZodEnum<{
            original: "original";
            three: "three";
            two: "two";
        }>>;
        steps: z.ZodOptional<z.ZodNumber>;
        cell: z.ZodOptional<z.ZodLiteral<1 | 2 | 3 | 4>>;
        strength: z.ZodOptional<z.ZodNumber>;
        black: z.ZodOptional<z.ZodNumber>;
        white: z.ZodOptional<z.ZodNumber>;
        gamma: z.ZodOptional<z.ZodNumber>;
        invert: z.ZodOptional<z.ZodBoolean>;
        polarity: z.ZodOptional<z.ZodEnum<{
            auto: "auto";
            "dark-ground": "dark-ground";
            "light-ground": "light-ground";
            same: "same";
        }>>;
        blur: z.ZodOptional<z.ZodNumber>;
        minFilter: z.ZodOptional<z.ZodNumber>;
        channel: z.ZodOptional<z.ZodEnum<{
            b: "b";
            g: "g";
            gray: "gray";
            r: "r";
        }>>;
        seed: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    type: z.ZodLiteral<"shot">;
    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
    fit: z.ZodOptional<z.ZodEnum<{
        fit: "fit";
        width: "width";
    }>>;
    aspect: z.ZodOptional<z.ZodString>;
    crop: z.ZodOptional<z.ZodEnum<{
        center: "center";
        top: "top";
    }>>;
    caption: z.ZodOptional<z.ZodString>;
    captionSize: z.ZodOptional<z.ZodLiteral<15 | 16>>;
    width: z.ZodOptional<z.ZodNumber>;
    border: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>;
export declare const pictureBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    trim: z.ZodOptional<z.ZodObject<{
        left: z.ZodNumber;
        right: z.ZodNumber;
        top: z.ZodNumber;
        bottom: z.ZodNumber;
    }, z.core.$strict>>;
    mask: z.ZodOptional<z.ZodString>;
    adjust: z.ZodOptional<z.ZodObject<{
        transparency: z.ZodOptional<z.ZodNumber>;
        brightness: z.ZodOptional<z.ZodNumber>;
        contrast: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    frame: z.ZodOptional<z.ZodObject<{
        weight: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2 | 3 | 4 | 8 | 12>>;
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
        dash: z.ZodOptional<z.ZodEnum<{
            dash: "dash";
            dashDot: "dashDot";
            dot: "dot";
            longDash: "longDash";
            longDashDot: "longDashDot";
            solid: "solid";
        }>>;
    }, z.core.$strict>>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    dither: z.ZodOptional<z.ZodObject<{
        pattern: z.ZodEnum<{
            bayer4: "bayer4";
            bayer8: "bayer8";
            blue64: "blue64";
            halftone: "halftone";
            random: "random";
        }>;
        tone: z.ZodOptional<z.ZodEnum<{
            original: "original";
            three: "three";
            two: "two";
        }>>;
        steps: z.ZodOptional<z.ZodNumber>;
        cell: z.ZodOptional<z.ZodLiteral<1 | 2 | 3 | 4>>;
        strength: z.ZodOptional<z.ZodNumber>;
        black: z.ZodOptional<z.ZodNumber>;
        white: z.ZodOptional<z.ZodNumber>;
        gamma: z.ZodOptional<z.ZodNumber>;
        invert: z.ZodOptional<z.ZodBoolean>;
        polarity: z.ZodOptional<z.ZodEnum<{
            auto: "auto";
            "dark-ground": "dark-ground";
            "light-ground": "light-ground";
            same: "same";
        }>>;
        blur: z.ZodOptional<z.ZodNumber>;
        minFilter: z.ZodOptional<z.ZodNumber>;
        channel: z.ZodOptional<z.ZodEnum<{
            b: "b";
            g: "g";
            gray: "gray";
            r: "r";
        }>>;
        seed: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    type: z.ZodLiteral<"picture">;
    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
    position: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        center: "center";
        top: "top";
    }>>;
    side: z.ZodOptional<z.ZodEnum<{
        "lower-left": "lower-left";
        "lower-right": "lower-right";
        "upper-left": "upper-left";
    }>>;
}, z.core.$strict>;
export declare const pairBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"pair">;
    ratio: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"1/1">, z.ZodObject<{
        left: z.ZodNumber;
        right: z.ZodNumber;
    }, z.core.$strict>]>>;
    gap: z.ZodOptional<z.ZodLiteral<28 | 40>>;
    captionSize: z.ZodOptional<z.ZodLiteral<15 | 16>>;
    figures: z.ZodArray<z.ZodObject<{
        assets: z.ZodArray<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
        caption: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const tilesBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"tiles">;
    columns: z.ZodLiteral<4 | 5 | 6>;
    aspect: z.ZodEnum<{
        "1/1": "1/1";
        "16/10": "16/10";
        "16/9": "16/9";
    }>;
    labelSize: z.ZodOptional<z.ZodLiteral<15 | 20>>;
    items: z.ZodArray<z.ZodObject<{
        asset: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
        label: z.ZodOptional<z.ZodString>;
        sub: z.ZodOptional<z.ZodString>;
        marker: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>>;
    more: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const detailsBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"details">;
    columns: z.ZodLiteral<3>;
    rowHeights: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
    items: z.ZodArray<z.ZodObject<{
        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
        caption: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const boardBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"board">;
    columns: z.ZodTuple<[z.ZodLiteral<128>, z.ZodLiteral<250>, z.ZodLiteral<200>, z.ZodLiteral<"fr">], null>;
    rows: z.ZodArray<z.ZodObject<{
        asset: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
        name: z.ZodString;
        address: z.ZodOptional<z.ZodString>;
        state: z.ZodObject<{
            name: z.ZodEnum<{
                "adjustments-horizontal": "adjustments-horizontal";
                "archive-box": "archive-box";
                "arrow-down-tray": "arrow-down-tray";
                "arrow-right": "arrow-right";
                "arrow-top-right-on-square": "arrow-top-right-on-square";
                "arrow-up": "arrow-up";
                "arrows-right-left": "arrows-right-left";
                "arrows-up-down": "arrows-up-down";
                "bars-3": "bars-3";
                "bars-3-bottom-left": "bars-3-bottom-left";
                "bars-3-bottom-right": "bars-3-bottom-right";
                "bars-3-center-left": "bars-3-center-left";
                beaker: "beaker";
                bell: "bell";
                bolt: "bolt";
                "book-open": "book-open";
                briefcase: "briefcase";
                "building-office-2": "building-office-2";
                "chat-bubble-left-right": "chat-bubble-left-right";
                "check-badge": "check-badge";
                "check-circle": "check-circle";
                "clipboard-document-check": "clipboard-document-check";
                clock: "clock";
                "code-bracket": "code-bracket";
                "cog-6-tooth": "cog-6-tooth";
                "command-line": "command-line";
                cube: "cube";
                "cursor-arrow-rays": "cursor-arrow-rays";
                "device-phone-mobile": "device-phone-mobile";
                "document-text": "document-text";
                envelope: "envelope";
                "exclamation-circle": "exclamation-circle";
                eye: "eye";
                "eye-slash": "eye-slash";
                "finger-print": "finger-print";
                folder: "folder";
                "globe-alt": "globe-alt";
                "gt-mark": "gt-mark";
                home: "home";
                identification: "identification";
                inbox: "inbox";
                key: "key";
                language: "language";
                "list-bullet": "list-bullet";
                "lock-closed": "lock-closed";
                "lock-open": "lock-open";
                "magnifying-glass": "magnifying-glass";
                map: "map";
                newspaper: "newspaper";
                "paint-brush": "paint-brush";
                "pause-circle": "pause-circle";
                "pencil-square": "pencil-square";
                photo: "photo";
                play: "play";
                plus: "plus";
                "presentation-chart-bar": "presentation-chart-bar";
                "rectangle-stack": "rectangle-stack";
                "rocket-launch": "rocket-launch";
                scale: "scale";
                server: "server";
                signal: "signal";
                sparkles: "sparkles";
                "squares-2x2": "squares-2x2";
                star: "star";
                swatch: "swatch";
                "table-cells": "table-cells";
                tag: "tag";
                "user-circle": "user-circle";
                "user-group": "user-group";
                "view-columns": "view-columns";
                "wrench-screwdriver": "wrench-screwdriver";
                "x-circle": "x-circle";
            }>;
            color: z.ZodOptional<z.ZodEnum<{
                info: "info";
                no: "no";
                ok: "ok";
                warn: "warn";
            }>>;
        }, z.core.$strict>;
        note: z.ZodString;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const panelBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"panel">;
    code: z.ZodString;
    size: z.ZodOptional<z.ZodLiteral<15 | 17>>;
    pre: z.ZodOptional<z.ZodBoolean>;
    term: z.ZodOptional<z.ZodBoolean>;
    marks: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strict>;
export declare const diaBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    type: z.ZodLiteral<"dia">;
    fit: z.ZodUnion<readonly [z.ZodLiteral<"slot">, z.ZodObject<{
        viewBox: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strict>]>;
    data: z.ZodOptional<z.ZodObject<{
        w: z.ZodNumber;
        h: z.ZodNumber;
        lines: z.ZodArray<z.ZodObject<{
            x1: z.ZodNumber;
            y1: z.ZodNumber;
            x2: z.ZodNumber;
            y2: z.ZodNumber;
            stroke: z.ZodEnum<{
                hair: "hair";
                ink: "ink";
                mid: "mid";
            }>;
            width: z.ZodOptional<z.ZodLiteral<1 | 1.5>>;
        }, z.core.$strict>>;
        rects: z.ZodArray<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            fill: z.ZodEnum<{
                ink: "ink";
                none: "none";
                paper: "paper";
                plate: "plate";
            }>;
            stroke: z.ZodOptional<z.ZodEnum<{
                hair: "hair";
                ink: "ink";
                mid: "mid";
            }>>;
            opacity: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        markers: z.ZodArray<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
        }, z.core.$strict>>;
        texts: z.ZodArray<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            text: z.ZodString;
            size: z.ZodLiteral<18 | 20 | 26>;
            anchor: z.ZodOptional<z.ZodEnum<{
                end: "end";
                middle: "middle";
                start: "start";
            }>>;
        }, z.core.$strict>>;
        icons: z.ZodArray<z.ZodObject<{
            name: z.ZodEnum<{
                "adjustments-horizontal": "adjustments-horizontal";
                "archive-box": "archive-box";
                "arrow-down-tray": "arrow-down-tray";
                "arrow-right": "arrow-right";
                "arrow-top-right-on-square": "arrow-top-right-on-square";
                "arrow-up": "arrow-up";
                "arrows-right-left": "arrows-right-left";
                "arrows-up-down": "arrows-up-down";
                "bars-3": "bars-3";
                "bars-3-bottom-left": "bars-3-bottom-left";
                "bars-3-bottom-right": "bars-3-bottom-right";
                "bars-3-center-left": "bars-3-center-left";
                beaker: "beaker";
                bell: "bell";
                bolt: "bolt";
                "book-open": "book-open";
                briefcase: "briefcase";
                "building-office-2": "building-office-2";
                "chat-bubble-left-right": "chat-bubble-left-right";
                "check-badge": "check-badge";
                "check-circle": "check-circle";
                "clipboard-document-check": "clipboard-document-check";
                clock: "clock";
                "code-bracket": "code-bracket";
                "cog-6-tooth": "cog-6-tooth";
                "command-line": "command-line";
                cube: "cube";
                "cursor-arrow-rays": "cursor-arrow-rays";
                "device-phone-mobile": "device-phone-mobile";
                "document-text": "document-text";
                envelope: "envelope";
                "exclamation-circle": "exclamation-circle";
                eye: "eye";
                "eye-slash": "eye-slash";
                "finger-print": "finger-print";
                folder: "folder";
                "globe-alt": "globe-alt";
                "gt-mark": "gt-mark";
                home: "home";
                identification: "identification";
                inbox: "inbox";
                key: "key";
                language: "language";
                "list-bullet": "list-bullet";
                "lock-closed": "lock-closed";
                "lock-open": "lock-open";
                "magnifying-glass": "magnifying-glass";
                map: "map";
                newspaper: "newspaper";
                "paint-brush": "paint-brush";
                "pause-circle": "pause-circle";
                "pencil-square": "pencil-square";
                photo: "photo";
                play: "play";
                plus: "plus";
                "presentation-chart-bar": "presentation-chart-bar";
                "rectangle-stack": "rectangle-stack";
                "rocket-launch": "rocket-launch";
                scale: "scale";
                server: "server";
                signal: "signal";
                sparkles: "sparkles";
                "squares-2x2": "squares-2x2";
                star: "star";
                swatch: "swatch";
                "table-cells": "table-cells";
                tag: "tag";
                "user-circle": "user-circle";
                "user-group": "user-group";
                "view-columns": "view-columns";
                "wrench-screwdriver": "wrench-screwdriver";
                "x-circle": "x-circle";
            }>;
            x: z.ZodNumber;
            y: z.ZodNumber;
            size: z.ZodLiteral<20 | 24>;
            color: z.ZodOptional<z.ZodEnum<{
                info: "info";
                no: "no";
                ok: "ok";
                warn: "warn";
            }>>;
        }, z.core.$strict>>;
        marks: z.ZodArray<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            iso: z.ZodOptional<z.ZodLiteral<true>>;
        }, z.core.$strict>>;
        polygons: z.ZodOptional<z.ZodArray<z.ZodObject<{
            points: z.ZodArray<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
            fill: z.ZodEnum<{
                ink: "ink";
                none: "none";
                paper: "paper";
                plate: "plate";
            }>;
            opacity: z.ZodOptional<z.ZodNumber>;
            stroke: z.ZodOptional<z.ZodEnum<{
                hair: "hair";
                ink: "ink";
                mid: "mid";
            }>>;
            width: z.ZodOptional<z.ZodLiteral<1 | 1.5>>;
        }, z.core.$strict>>>;
    }, z.core.$strict>>;
    svg: z.ZodOptional<z.ZodString>;
    alt: z.ZodString;
}, z.core.$strict>;
export declare const ditherBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    type: z.ZodLiteral<"dither">;
    height: z.ZodLiteral<220>;
    ramp: z.ZodLiteral<"linear-x">;
    border: z.ZodOptional<z.ZodLiteral<true>>;
    alt: z.ZodString;
}, z.core.$strict>;
export declare const markBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"mark">;
    w: z.ZodNumber;
    h: z.ZodNumber;
}, z.core.$strict>;
export declare const markSizesBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"markSizes">;
    sizes: z.ZodArray<z.ZodNumber>;
}, z.core.$strict>;
export declare const matrixBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"matrix">;
    cells: z.ZodArray<z.ZodArray<z.ZodNumber>>;
    caption: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const logoPlatesBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"logoPlates">;
    items: z.ZodArray<z.ZodObject<{
        asset: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
        mark: z.ZodOptional<z.ZodLiteral<true>>;
        name: z.ZodString;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const htmlBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"html">;
    css: z.ZodString;
    html: z.ZodString;
    note: z.ZodString;
    htmlSanitized: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strict>;
export declare const boxBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"box">;
    fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
    stroke: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
    strokeWidth: z.ZodOptional<z.ZodLiteral<0 | 1 | 1.5 | 2>>;
    radius: z.ZodOptional<z.ZodNumber>;
    padding: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodObject<{
        top: z.ZodNumber;
        right: z.ZodNumber;
        bottom: z.ZodNumber;
        left: z.ZodNumber;
    }, z.core.$strict>]>>;
    height: z.ZodOptional<z.ZodNumber>;
    text: z.ZodOptional<z.ZodString>;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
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
    dash: z.ZodOptional<z.ZodEnum<{
        dash: "dash";
        dashDot: "dashDot";
        dot: "dot";
        longDash: "longDash";
        longDashDot: "longDashDot";
        solid: "solid";
    }>>;
    valign: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        middle: "middle";
        top: "top";
    }>>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    autofit: z.ZodOptional<z.ZodEnum<{
        grow: "grow";
        none: "none";
        shrink: "shrink";
    }>>;
}, z.core.$strict>;
export declare const shapeBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"shape">;
    shape: z.ZodEnum<{
        [x: string]: string;
    }>;
    fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
    stroke: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
    width: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2 | 3 | 4>>;
    radius: z.ZodOptional<z.ZodNumber>;
    arrowheads: z.ZodOptional<z.ZodEnum<{
        both: "both";
        end: "end";
        none: "none";
        start: "start";
    }>>;
    orientation: z.ZodOptional<z.ZodEnum<{
        "diagonal-down": "diagonal-down";
        "diagonal-up": "diagonal-up";
        horizontal: "horizontal";
        vertical: "vertical";
    }>>;
    height: z.ZodOptional<z.ZodNumber>;
    text: z.ZodOptional<z.ZodString>;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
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
    padding: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodObject<{
        top: z.ZodNumber;
        right: z.ZodNumber;
        bottom: z.ZodNumber;
        left: z.ZodNumber;
    }, z.core.$strict>]>>;
    valign: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        middle: "middle";
        top: "top";
    }>>;
    autofit: z.ZodOptional<z.ZodEnum<{
        grow: "grow";
        none: "none";
        shrink: "shrink";
    }>>;
    adjust: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
    dash: z.ZodOptional<z.ZodEnum<{
        dash: "dash";
        dashDot: "dashDot";
        dot: "dot";
        longDash: "longDash";
        longDashDot: "longDashDot";
        solid: "solid";
    }>>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    bend: z.ZodOptional<z.ZodNumber>;
    axis: z.ZodOptional<z.ZodEnum<{
        horizontal: "horizontal";
        "horizontal-vertical": "horizontal-vertical";
        vertical: "vertical";
        "vertical-horizontal": "vertical-horizontal";
    }>>;
    points: z.ZodOptional<z.ZodArray<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>>;
    closed: z.ZodOptional<z.ZodLiteral<true>>;
    lineStart: z.ZodOptional<z.ZodEnum<{
        fillArrow: "fillArrow";
        fillCircle: "fillCircle";
        fillDiamond: "fillDiamond";
        fillSquare: "fillSquare";
        none: "none";
        openArrow: "openArrow";
        openCircle: "openCircle";
        openDiamond: "openDiamond";
        openSquare: "openSquare";
        stealth: "stealth";
    }>>;
    lineEnd: z.ZodOptional<z.ZodEnum<{
        fillArrow: "fillArrow";
        fillCircle: "fillCircle";
        fillDiamond: "fillDiamond";
        fillSquare: "fillSquare";
        none: "none";
        openArrow: "openArrow";
        openCircle: "openCircle";
        openDiamond: "openDiamond";
        openSquare: "openSquare";
        stealth: "stealth";
    }>>;
    connect: z.ZodOptional<z.ZodObject<{
        start: z.ZodOptional<z.ZodObject<{
            block: z.ZodString;
            site: z.ZodNumber;
        }, z.core.$strict>>;
        end: z.ZodOptional<z.ZodObject<{
            block: z.ZodString;
            site: z.ZodNumber;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
/**
 * Whether Format options draws a shape field for a block of this kind (the polish round,
 * docs/archive/rounds/POLISH.md item 52; audit-chrome item 7, audit-objects item 13: a star listed "Corner
 * radius", "Arrowheads", "Orientation" and "Height"). Google's rectangle shows Size and rotation,
 * Position, Text fitting and Alt text, so a field a kind never reads is not drawn: the corner
 * radius belongs to the rounded rectangle, the arrowheads to the arrow and the connectors, the
 * orientation and the attachments to the four connector kinds, the bend and the axis to the two
 * bending ones, the points to the path kinds, `closed` to the two that close, the line ends to
 * every line kind, the adjust values to a preset with adjust guides, the text fields to a closed
 * shape, the fill to a closed shape or a closed curve, and the flow height to a block without a
 * position box. `path` is the field name or its JSON pointer. Pure; format-sections.ts reads it.
 */
export declare function shapeFieldApplies(path: string, block: {
    shape: string;
    pos?: unknown;
    closed?: true;
}): boolean;
export declare const ruleBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"rule">;
    orientation: z.ZodEnum<{
        horizontal: "horizontal";
        vertical: "vertical";
    }>;
    length: z.ZodOptional<z.ZodNumber>;
    weight: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2>>;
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
    dash: z.ZodOptional<z.ZodEnum<{
        dash: "dash";
        dashDot: "dashDot";
        dot: "dot";
        longDash: "longDash";
        longDashDot: "longDashDot";
        solid: "solid";
    }>>;
}, z.core.$strict>;
export declare const textBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"text">;
    text: z.ZodString;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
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
    outline: z.ZodOptional<z.ZodObject<{
        color: z.ZodNonOptional<z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
        }>, z.ZodTemplateLiteral<`#${string}`>]>>>;
        width: z.ZodLiteral<1 | 1.5 | 2>;
    }, z.core.$strict>>;
    valign: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        middle: "middle";
        top: "top";
    }>>;
    padding: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodObject<{
        top: z.ZodNumber;
        right: z.ZodNumber;
        bottom: z.ZodNumber;
        left: z.ZodNumber;
    }, z.core.$strict>]>>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    autofit: z.ZodOptional<z.ZodEnum<{
        grow: "grow";
        none: "none";
        shrink: "shrink";
    }>>;
}, z.core.$strict>;
export declare const iconBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"icon">;
    name: z.ZodEnum<{
        "adjustments-horizontal": "adjustments-horizontal";
        "archive-box": "archive-box";
        "arrow-down-tray": "arrow-down-tray";
        "arrow-right": "arrow-right";
        "arrow-top-right-on-square": "arrow-top-right-on-square";
        "arrow-up": "arrow-up";
        "arrows-right-left": "arrows-right-left";
        "arrows-up-down": "arrows-up-down";
        "bars-3": "bars-3";
        "bars-3-bottom-left": "bars-3-bottom-left";
        "bars-3-bottom-right": "bars-3-bottom-right";
        "bars-3-center-left": "bars-3-center-left";
        beaker: "beaker";
        bell: "bell";
        bolt: "bolt";
        "book-open": "book-open";
        briefcase: "briefcase";
        "building-office-2": "building-office-2";
        "chat-bubble-left-right": "chat-bubble-left-right";
        "check-badge": "check-badge";
        "check-circle": "check-circle";
        "clipboard-document-check": "clipboard-document-check";
        clock: "clock";
        "code-bracket": "code-bracket";
        "cog-6-tooth": "cog-6-tooth";
        "command-line": "command-line";
        cube: "cube";
        "cursor-arrow-rays": "cursor-arrow-rays";
        "device-phone-mobile": "device-phone-mobile";
        "document-text": "document-text";
        envelope: "envelope";
        "exclamation-circle": "exclamation-circle";
        eye: "eye";
        "eye-slash": "eye-slash";
        "finger-print": "finger-print";
        folder: "folder";
        "globe-alt": "globe-alt";
        "gt-mark": "gt-mark";
        home: "home";
        identification: "identification";
        inbox: "inbox";
        key: "key";
        language: "language";
        "list-bullet": "list-bullet";
        "lock-closed": "lock-closed";
        "lock-open": "lock-open";
        "magnifying-glass": "magnifying-glass";
        map: "map";
        newspaper: "newspaper";
        "paint-brush": "paint-brush";
        "pause-circle": "pause-circle";
        "pencil-square": "pencil-square";
        photo: "photo";
        play: "play";
        plus: "plus";
        "presentation-chart-bar": "presentation-chart-bar";
        "rectangle-stack": "rectangle-stack";
        "rocket-launch": "rocket-launch";
        scale: "scale";
        server: "server";
        signal: "signal";
        sparkles: "sparkles";
        "squares-2x2": "squares-2x2";
        star: "star";
        swatch: "swatch";
        "table-cells": "table-cells";
        tag: "tag";
        "user-circle": "user-circle";
        "user-group": "user-group";
        "view-columns": "view-columns";
        "wrench-screwdriver": "wrench-screwdriver";
        "x-circle": "x-circle";
    }>;
    size: z.ZodOptional<z.ZodLiteral<16 | 20 | 24 | 32 | 48 | 64 | 96>>;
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
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const tableBlockSchema: z.ZodObject<{
    type: z.ZodLiteral<"table">;
    columns: z.ZodArray<z.ZodObject<{
        width: z.ZodOptional<z.ZodNumber>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            left: "left";
            right: "right";
        }>>;
        fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
    }, z.core.$strict>>;
    rows: z.ZodArray<z.ZodObject<{
        cells: z.ZodArray<z.ZodString>;
        header: z.ZodOptional<z.ZodLiteral<true>>;
        height: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    valign: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        middle: "middle";
        top: "top";
    }>>;
    border: z.ZodOptional<z.ZodObject<{
        weight: z.ZodLiteral<0 | 1 | 1.5 | 2>;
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
        dash: z.ZodOptional<z.ZodEnum<{
            dash: "dash";
            dashDot: "dashDot";
            dot: "dot";
            longDash: "longDash";
            longDashDot: "longDashDot";
            solid: "solid";
        }>>;
    }, z.core.$strict>>;
    size: z.ZodOptional<z.ZodLiteral<15 | 16 | 17 | 18 | 20>>;
    spans: z.ZodOptional<z.ZodArray<z.ZodObject<{
        row: z.ZodNumber;
        column: z.ZodNumber;
        rows: z.ZodNumber;
        columns: z.ZodNumber;
    }, z.core.$strict>>>;
    cells: z.ZodOptional<z.ZodArray<z.ZodObject<{
        row: z.ZodNumber;
        column: z.ZodNumber;
        fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
        border: z.ZodOptional<z.ZodObject<{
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
            weight: z.ZodOptional<z.ZodLiteral<0 | 1 | 1.5 | 2>>;
            dash: z.ZodOptional<z.ZodEnum<{
                dash: "dash";
                dashDot: "dashDot";
                dot: "dot";
                longDash: "longDash";
                longDashDot: "longDashDot";
                solid: "solid";
            }>>;
        }, z.core.$strict>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            left: "left";
            right: "right";
        }>>;
    }, z.core.$strict>>>;
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const chartBlockSchema: z.ZodObject<{
    type: z.ZodLiteral<"chart">;
    kind: z.ZodEnum<{
        bar: "bar";
        column: "column";
        line: "line";
        pie: "pie";
    }>;
    categories: z.ZodArray<z.ZodString>;
    series: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        values: z.ZodArray<z.ZodNumber>;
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
    }, z.core.$strict>>;
    title: z.ZodOptional<z.ZodString>;
    legend: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        left: "left";
        none: "none";
        right: "right";
        top: "top";
    }>>;
    numberFormat: z.ZodOptional<z.ZodEnum<{
        currency: "currency";
        percent: "percent";
        plain: "plain";
        thousands: "thousands";
    }>>;
    labels: z.ZodOptional<z.ZodLiteral<true>>;
    height: z.ZodOptional<z.ZodNumber>;
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>;
/** Recursive through composite cells; typed explicitly so the cycle resolves. */
export declare const blockSchema: z.ZodType<Block>;
export declare const COMPOSITE_JUSTIFY: readonly ['start', 'space-between'];
export declare const COMPOSITE_ALIGN: readonly ['start', 'center', 'end', 'stretch'];
export declare const compositeBlockSchema: z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"composite">;
    tracks: z.ZodString;
    gap: z.ZodOptional<z.ZodNumber>;
    justify: z.ZodOptional<z.ZodEnum<{
        "space-between": "space-between";
        start: "start";
    }>>;
    align: z.ZodOptional<z.ZodEnum<{
        center: "center";
        end: "end";
        start: "start";
        stretch: "stretch";
    }>>;
    caption: z.ZodOptional<z.ZodString>;
    captionSize: z.ZodOptional<z.ZodLiteral<15 | 16>>;
    cells: z.ZodArray<z.ZodObject<{
        blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
        span: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const blockUnionSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"heading">;
    level: z.ZodEnum<{
        big: "big";
        h1: "h1";
        h2: "h2";
        title: "title";
    }>;
    text: z.ZodString;
    marginTop: z.ZodOptional<z.ZodNumber>;
    marginBottom: z.ZodOptional<z.ZodLiteral<0 | 18>>;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
    autofit: z.ZodOptional<z.ZodEnum<{
        grow: "grow";
        none: "none";
        shrink: "shrink";
    }>>;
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
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"paragraph">;
    text: z.ZodString;
    role: z.ZodOptional<z.ZodEnum<{
        body: "body";
        cap: "cap";
        lead: "lead";
    }>>;
    tone: z.ZodOptional<z.ZodEnum<{
        ink: "ink";
        muted: "muted";
    }>>;
    measure: z.ZodOptional<z.ZodNumber>;
    marginTop: z.ZodOptional<z.ZodNumber>;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
    autofit: z.ZodOptional<z.ZodEnum<{
        grow: "grow";
        none: "none";
        shrink: "shrink";
    }>>;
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
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"credit">;
    text: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"rows">;
    key: z.ZodLiteral<90 | 120 | 150 | 180 | 190 | 200 | 220 | 240 | 250 | 300>;
    tight: z.ZodOptional<z.ZodBoolean>;
    links: z.ZodOptional<z.ZodBoolean>;
    minRowHeight: z.ZodOptional<z.ZodNumber>;
    items: z.ZodArray<z.ZodObject<{
        key: z.ZodString;
        icon: z.ZodOptional<z.ZodObject<{
            name: z.ZodEnum<{
                "adjustments-horizontal": "adjustments-horizontal";
                "archive-box": "archive-box";
                "arrow-down-tray": "arrow-down-tray";
                "arrow-right": "arrow-right";
                "arrow-top-right-on-square": "arrow-top-right-on-square";
                "arrow-up": "arrow-up";
                "arrows-right-left": "arrows-right-left";
                "arrows-up-down": "arrows-up-down";
                "bars-3": "bars-3";
                "bars-3-bottom-left": "bars-3-bottom-left";
                "bars-3-bottom-right": "bars-3-bottom-right";
                "bars-3-center-left": "bars-3-center-left";
                beaker: "beaker";
                bell: "bell";
                bolt: "bolt";
                "book-open": "book-open";
                briefcase: "briefcase";
                "building-office-2": "building-office-2";
                "chat-bubble-left-right": "chat-bubble-left-right";
                "check-badge": "check-badge";
                "check-circle": "check-circle";
                "clipboard-document-check": "clipboard-document-check";
                clock: "clock";
                "code-bracket": "code-bracket";
                "cog-6-tooth": "cog-6-tooth";
                "command-line": "command-line";
                cube: "cube";
                "cursor-arrow-rays": "cursor-arrow-rays";
                "device-phone-mobile": "device-phone-mobile";
                "document-text": "document-text";
                envelope: "envelope";
                "exclamation-circle": "exclamation-circle";
                eye: "eye";
                "eye-slash": "eye-slash";
                "finger-print": "finger-print";
                folder: "folder";
                "globe-alt": "globe-alt";
                "gt-mark": "gt-mark";
                home: "home";
                identification: "identification";
                inbox: "inbox";
                key: "key";
                language: "language";
                "list-bullet": "list-bullet";
                "lock-closed": "lock-closed";
                "lock-open": "lock-open";
                "magnifying-glass": "magnifying-glass";
                map: "map";
                newspaper: "newspaper";
                "paint-brush": "paint-brush";
                "pause-circle": "pause-circle";
                "pencil-square": "pencil-square";
                photo: "photo";
                play: "play";
                plus: "plus";
                "presentation-chart-bar": "presentation-chart-bar";
                "rectangle-stack": "rectangle-stack";
                "rocket-launch": "rocket-launch";
                scale: "scale";
                server: "server";
                signal: "signal";
                sparkles: "sparkles";
                "squares-2x2": "squares-2x2";
                star: "star";
                swatch: "swatch";
                "table-cells": "table-cells";
                tag: "tag";
                "user-circle": "user-circle";
                "user-group": "user-group";
                "view-columns": "view-columns";
                "wrench-screwdriver": "wrench-screwdriver";
                "x-circle": "x-circle";
            }>;
            color: z.ZodOptional<z.ZodEnum<{
                info: "info";
                no: "no";
                ok: "ok";
                warn: "warn";
            }>>;
        }, z.core.$strict>>;
        value: z.ZodString;
        ext: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"plain">;
    size: z.ZodOptional<z.ZodLiteral<20 | 22 | 24>>;
    numbered: z.ZodOptional<z.ZodLiteral<true>>;
    marker: z.ZodOptional<z.ZodEnum<{
        bullet: "bullet";
        number: "number";
        rule: "rule";
    }>>;
    preset: z.ZodOptional<z.ZodEnum<{
        "arrow-diamond-disc": "arrow-diamond-disc";
        "arrow3d-circle-square": "arrow3d-circle-square";
        checkbox: "checkbox";
        "diamond-circle-square": "diamond-circle-square";
        "diamondx-arrow3d-square": "diamondx-arrow3d-square";
        "diamondx-hollowdiamond-square": "diamondx-hollowdiamond-square";
        "digit-alpha-roman": "digit-alpha-roman";
        "digit-alpha-roman-parens": "digit-alpha-roman-parens";
        "digit-nested": "digit-nested";
        "disc-circle-square": "disc-circle-square";
        "lefttriangle-diamond-disc": "lefttriangle-diamond-disc";
        "star-circle-square": "star-circle-square";
        "upperalpha-alpha-roman": "upperalpha-alpha-roman";
        "upperroman-upperalpha-digit": "upperroman-upperalpha-digit";
        "zerodigit-alpha-roman": "zerodigit-alpha-roman";
    }>>;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
    items: z.ZodArray<z.ZodObject<{
        text: z.ZodString;
        icon: z.ZodOptional<z.ZodObject<{
            name: z.ZodEnum<{
                "adjustments-horizontal": "adjustments-horizontal";
                "archive-box": "archive-box";
                "arrow-down-tray": "arrow-down-tray";
                "arrow-right": "arrow-right";
                "arrow-top-right-on-square": "arrow-top-right-on-square";
                "arrow-up": "arrow-up";
                "arrows-right-left": "arrows-right-left";
                "arrows-up-down": "arrows-up-down";
                "bars-3": "bars-3";
                "bars-3-bottom-left": "bars-3-bottom-left";
                "bars-3-bottom-right": "bars-3-bottom-right";
                "bars-3-center-left": "bars-3-center-left";
                beaker: "beaker";
                bell: "bell";
                bolt: "bolt";
                "book-open": "book-open";
                briefcase: "briefcase";
                "building-office-2": "building-office-2";
                "chat-bubble-left-right": "chat-bubble-left-right";
                "check-badge": "check-badge";
                "check-circle": "check-circle";
                "clipboard-document-check": "clipboard-document-check";
                clock: "clock";
                "code-bracket": "code-bracket";
                "cog-6-tooth": "cog-6-tooth";
                "command-line": "command-line";
                cube: "cube";
                "cursor-arrow-rays": "cursor-arrow-rays";
                "device-phone-mobile": "device-phone-mobile";
                "document-text": "document-text";
                envelope: "envelope";
                "exclamation-circle": "exclamation-circle";
                eye: "eye";
                "eye-slash": "eye-slash";
                "finger-print": "finger-print";
                folder: "folder";
                "globe-alt": "globe-alt";
                "gt-mark": "gt-mark";
                home: "home";
                identification: "identification";
                inbox: "inbox";
                key: "key";
                language: "language";
                "list-bullet": "list-bullet";
                "lock-closed": "lock-closed";
                "lock-open": "lock-open";
                "magnifying-glass": "magnifying-glass";
                map: "map";
                newspaper: "newspaper";
                "paint-brush": "paint-brush";
                "pause-circle": "pause-circle";
                "pencil-square": "pencil-square";
                photo: "photo";
                play: "play";
                plus: "plus";
                "presentation-chart-bar": "presentation-chart-bar";
                "rectangle-stack": "rectangle-stack";
                "rocket-launch": "rocket-launch";
                scale: "scale";
                server: "server";
                signal: "signal";
                sparkles: "sparkles";
                "squares-2x2": "squares-2x2";
                star: "star";
                swatch: "swatch";
                "table-cells": "table-cells";
                tag: "tag";
                "user-circle": "user-circle";
                "user-group": "user-group";
                "view-columns": "view-columns";
                "wrench-screwdriver": "wrench-screwdriver";
                "x-circle": "x-circle";
            }>;
            color: z.ZodOptional<z.ZodEnum<{
                info: "info";
                no: "no";
                ok: "ok";
                warn: "warn";
            }>>;
        }, z.core.$strict>>;
        no: z.ZodOptional<z.ZodLiteral<true>>;
        level: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"refs">;
    items: z.ZodArray<z.ZodString>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"say">;
    items: z.ZodArray<z.ZodObject<{
        quote: z.ZodString;
        note: z.ZodOptional<z.ZodString>;
        no: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"scales">;
    centerTick: z.ZodOptional<z.ZodBoolean>;
    items: z.ZodArray<z.ZodObject<{
        left: z.ZodString;
        right: z.ZodString;
        value: z.ZodNumber;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"spec">;
    weights: z.ZodArray<z.ZodLiteral<300 | 400 | 500 | 600 | 700 | 800>>;
    sample: z.ZodString;
    textRow: z.ZodOptional<z.ZodString>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"lang">;
    items: z.ZodArray<z.ZodObject<{
        script: z.ZodString;
        text: z.ZodString;
        label: z.ZodString;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"ladder">;
    rows: z.ZodArray<z.ZodObject<{
        size: z.ZodNumber;
        label: z.ZodString;
    }, z.core.$strict>>;
    valueWidth: z.ZodOptional<z.ZodLiteral<200 | 320>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"swatches">;
    items: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        value: z.ZodString;
        plate: z.ZodEnum<{
            ink: "ink";
            outline: "outline";
            paper: "paper";
            raised: "raised";
            ti: "ti";
        }>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    trim: z.ZodOptional<z.ZodObject<{
        left: z.ZodNumber;
        right: z.ZodNumber;
        top: z.ZodNumber;
        bottom: z.ZodNumber;
    }, z.core.$strict>>;
    mask: z.ZodOptional<z.ZodString>;
    adjust: z.ZodOptional<z.ZodObject<{
        transparency: z.ZodOptional<z.ZodNumber>;
        brightness: z.ZodOptional<z.ZodNumber>;
        contrast: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    frame: z.ZodOptional<z.ZodObject<{
        weight: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2 | 3 | 4 | 8 | 12>>;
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
        dash: z.ZodOptional<z.ZodEnum<{
            dash: "dash";
            dashDot: "dashDot";
            dot: "dot";
            longDash: "longDash";
            longDashDot: "longDashDot";
            solid: "solid";
        }>>;
    }, z.core.$strict>>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    dither: z.ZodOptional<z.ZodObject<{
        pattern: z.ZodEnum<{
            bayer4: "bayer4";
            bayer8: "bayer8";
            blue64: "blue64";
            halftone: "halftone";
            random: "random";
        }>;
        tone: z.ZodOptional<z.ZodEnum<{
            original: "original";
            three: "three";
            two: "two";
        }>>;
        steps: z.ZodOptional<z.ZodNumber>;
        cell: z.ZodOptional<z.ZodLiteral<1 | 2 | 3 | 4>>;
        strength: z.ZodOptional<z.ZodNumber>;
        black: z.ZodOptional<z.ZodNumber>;
        white: z.ZodOptional<z.ZodNumber>;
        gamma: z.ZodOptional<z.ZodNumber>;
        invert: z.ZodOptional<z.ZodBoolean>;
        polarity: z.ZodOptional<z.ZodEnum<{
            auto: "auto";
            "dark-ground": "dark-ground";
            "light-ground": "light-ground";
            same: "same";
        }>>;
        blur: z.ZodOptional<z.ZodNumber>;
        minFilter: z.ZodOptional<z.ZodNumber>;
        channel: z.ZodOptional<z.ZodEnum<{
            b: "b";
            g: "g";
            gray: "gray";
            r: "r";
        }>>;
        seed: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    type: z.ZodLiteral<"shot">;
    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
    fit: z.ZodOptional<z.ZodEnum<{
        fit: "fit";
        width: "width";
    }>>;
    aspect: z.ZodOptional<z.ZodString>;
    crop: z.ZodOptional<z.ZodEnum<{
        center: "center";
        top: "top";
    }>>;
    caption: z.ZodOptional<z.ZodString>;
    captionSize: z.ZodOptional<z.ZodLiteral<15 | 16>>;
    width: z.ZodOptional<z.ZodNumber>;
    border: z.ZodOptional<z.ZodBoolean>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"pair">;
    ratio: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"1/1">, z.ZodObject<{
        left: z.ZodNumber;
        right: z.ZodNumber;
    }, z.core.$strict>]>>;
    gap: z.ZodOptional<z.ZodLiteral<28 | 40>>;
    captionSize: z.ZodOptional<z.ZodLiteral<15 | 16>>;
    figures: z.ZodArray<z.ZodObject<{
        assets: z.ZodArray<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
        caption: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"tiles">;
    columns: z.ZodLiteral<4 | 5 | 6>;
    aspect: z.ZodEnum<{
        "1/1": "1/1";
        "16/10": "16/10";
        "16/9": "16/9";
    }>;
    labelSize: z.ZodOptional<z.ZodLiteral<15 | 20>>;
    items: z.ZodArray<z.ZodObject<{
        asset: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
        label: z.ZodOptional<z.ZodString>;
        sub: z.ZodOptional<z.ZodString>;
        marker: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>>;
    more: z.ZodOptional<z.ZodString>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"details">;
    columns: z.ZodLiteral<3>;
    rowHeights: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
    items: z.ZodArray<z.ZodObject<{
        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
        caption: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"board">;
    columns: z.ZodTuple<[z.ZodLiteral<128>, z.ZodLiteral<250>, z.ZodLiteral<200>, z.ZodLiteral<"fr">], null>;
    rows: z.ZodArray<z.ZodObject<{
        asset: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
        name: z.ZodString;
        address: z.ZodOptional<z.ZodString>;
        state: z.ZodObject<{
            name: z.ZodEnum<{
                "adjustments-horizontal": "adjustments-horizontal";
                "archive-box": "archive-box";
                "arrow-down-tray": "arrow-down-tray";
                "arrow-right": "arrow-right";
                "arrow-top-right-on-square": "arrow-top-right-on-square";
                "arrow-up": "arrow-up";
                "arrows-right-left": "arrows-right-left";
                "arrows-up-down": "arrows-up-down";
                "bars-3": "bars-3";
                "bars-3-bottom-left": "bars-3-bottom-left";
                "bars-3-bottom-right": "bars-3-bottom-right";
                "bars-3-center-left": "bars-3-center-left";
                beaker: "beaker";
                bell: "bell";
                bolt: "bolt";
                "book-open": "book-open";
                briefcase: "briefcase";
                "building-office-2": "building-office-2";
                "chat-bubble-left-right": "chat-bubble-left-right";
                "check-badge": "check-badge";
                "check-circle": "check-circle";
                "clipboard-document-check": "clipboard-document-check";
                clock: "clock";
                "code-bracket": "code-bracket";
                "cog-6-tooth": "cog-6-tooth";
                "command-line": "command-line";
                cube: "cube";
                "cursor-arrow-rays": "cursor-arrow-rays";
                "device-phone-mobile": "device-phone-mobile";
                "document-text": "document-text";
                envelope: "envelope";
                "exclamation-circle": "exclamation-circle";
                eye: "eye";
                "eye-slash": "eye-slash";
                "finger-print": "finger-print";
                folder: "folder";
                "globe-alt": "globe-alt";
                "gt-mark": "gt-mark";
                home: "home";
                identification: "identification";
                inbox: "inbox";
                key: "key";
                language: "language";
                "list-bullet": "list-bullet";
                "lock-closed": "lock-closed";
                "lock-open": "lock-open";
                "magnifying-glass": "magnifying-glass";
                map: "map";
                newspaper: "newspaper";
                "paint-brush": "paint-brush";
                "pause-circle": "pause-circle";
                "pencil-square": "pencil-square";
                photo: "photo";
                play: "play";
                plus: "plus";
                "presentation-chart-bar": "presentation-chart-bar";
                "rectangle-stack": "rectangle-stack";
                "rocket-launch": "rocket-launch";
                scale: "scale";
                server: "server";
                signal: "signal";
                sparkles: "sparkles";
                "squares-2x2": "squares-2x2";
                star: "star";
                swatch: "swatch";
                "table-cells": "table-cells";
                tag: "tag";
                "user-circle": "user-circle";
                "user-group": "user-group";
                "view-columns": "view-columns";
                "wrench-screwdriver": "wrench-screwdriver";
                "x-circle": "x-circle";
            }>;
            color: z.ZodOptional<z.ZodEnum<{
                info: "info";
                no: "no";
                ok: "ok";
                warn: "warn";
            }>>;
        }, z.core.$strict>;
        note: z.ZodString;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"composite">;
    tracks: z.ZodString;
    gap: z.ZodOptional<z.ZodNumber>;
    justify: z.ZodOptional<z.ZodEnum<{
        "space-between": "space-between";
        start: "start";
    }>>;
    align: z.ZodOptional<z.ZodEnum<{
        center: "center";
        end: "end";
        start: "start";
        stretch: "stretch";
    }>>;
    caption: z.ZodOptional<z.ZodString>;
    captionSize: z.ZodOptional<z.ZodLiteral<15 | 16>>;
    cells: z.ZodArray<z.ZodObject<{
        blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
        span: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"panel">;
    code: z.ZodString;
    size: z.ZodOptional<z.ZodLiteral<15 | 17>>;
    pre: z.ZodOptional<z.ZodBoolean>;
    term: z.ZodOptional<z.ZodBoolean>;
    marks: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    type: z.ZodLiteral<"dia">;
    fit: z.ZodUnion<readonly [z.ZodLiteral<"slot">, z.ZodObject<{
        viewBox: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strict>]>;
    data: z.ZodOptional<z.ZodObject<{
        w: z.ZodNumber;
        h: z.ZodNumber;
        lines: z.ZodArray<z.ZodObject<{
            x1: z.ZodNumber;
            y1: z.ZodNumber;
            x2: z.ZodNumber;
            y2: z.ZodNumber;
            stroke: z.ZodEnum<{
                hair: "hair";
                ink: "ink";
                mid: "mid";
            }>;
            width: z.ZodOptional<z.ZodLiteral<1 | 1.5>>;
        }, z.core.$strict>>;
        rects: z.ZodArray<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            fill: z.ZodEnum<{
                ink: "ink";
                none: "none";
                paper: "paper";
                plate: "plate";
            }>;
            stroke: z.ZodOptional<z.ZodEnum<{
                hair: "hair";
                ink: "ink";
                mid: "mid";
            }>>;
            opacity: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        markers: z.ZodArray<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
        }, z.core.$strict>>;
        texts: z.ZodArray<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            text: z.ZodString;
            size: z.ZodLiteral<18 | 20 | 26>;
            anchor: z.ZodOptional<z.ZodEnum<{
                end: "end";
                middle: "middle";
                start: "start";
            }>>;
        }, z.core.$strict>>;
        icons: z.ZodArray<z.ZodObject<{
            name: z.ZodEnum<{
                "adjustments-horizontal": "adjustments-horizontal";
                "archive-box": "archive-box";
                "arrow-down-tray": "arrow-down-tray";
                "arrow-right": "arrow-right";
                "arrow-top-right-on-square": "arrow-top-right-on-square";
                "arrow-up": "arrow-up";
                "arrows-right-left": "arrows-right-left";
                "arrows-up-down": "arrows-up-down";
                "bars-3": "bars-3";
                "bars-3-bottom-left": "bars-3-bottom-left";
                "bars-3-bottom-right": "bars-3-bottom-right";
                "bars-3-center-left": "bars-3-center-left";
                beaker: "beaker";
                bell: "bell";
                bolt: "bolt";
                "book-open": "book-open";
                briefcase: "briefcase";
                "building-office-2": "building-office-2";
                "chat-bubble-left-right": "chat-bubble-left-right";
                "check-badge": "check-badge";
                "check-circle": "check-circle";
                "clipboard-document-check": "clipboard-document-check";
                clock: "clock";
                "code-bracket": "code-bracket";
                "cog-6-tooth": "cog-6-tooth";
                "command-line": "command-line";
                cube: "cube";
                "cursor-arrow-rays": "cursor-arrow-rays";
                "device-phone-mobile": "device-phone-mobile";
                "document-text": "document-text";
                envelope: "envelope";
                "exclamation-circle": "exclamation-circle";
                eye: "eye";
                "eye-slash": "eye-slash";
                "finger-print": "finger-print";
                folder: "folder";
                "globe-alt": "globe-alt";
                "gt-mark": "gt-mark";
                home: "home";
                identification: "identification";
                inbox: "inbox";
                key: "key";
                language: "language";
                "list-bullet": "list-bullet";
                "lock-closed": "lock-closed";
                "lock-open": "lock-open";
                "magnifying-glass": "magnifying-glass";
                map: "map";
                newspaper: "newspaper";
                "paint-brush": "paint-brush";
                "pause-circle": "pause-circle";
                "pencil-square": "pencil-square";
                photo: "photo";
                play: "play";
                plus: "plus";
                "presentation-chart-bar": "presentation-chart-bar";
                "rectangle-stack": "rectangle-stack";
                "rocket-launch": "rocket-launch";
                scale: "scale";
                server: "server";
                signal: "signal";
                sparkles: "sparkles";
                "squares-2x2": "squares-2x2";
                star: "star";
                swatch: "swatch";
                "table-cells": "table-cells";
                tag: "tag";
                "user-circle": "user-circle";
                "user-group": "user-group";
                "view-columns": "view-columns";
                "wrench-screwdriver": "wrench-screwdriver";
                "x-circle": "x-circle";
            }>;
            x: z.ZodNumber;
            y: z.ZodNumber;
            size: z.ZodLiteral<20 | 24>;
            color: z.ZodOptional<z.ZodEnum<{
                info: "info";
                no: "no";
                ok: "ok";
                warn: "warn";
            }>>;
        }, z.core.$strict>>;
        marks: z.ZodArray<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            iso: z.ZodOptional<z.ZodLiteral<true>>;
        }, z.core.$strict>>;
        polygons: z.ZodOptional<z.ZodArray<z.ZodObject<{
            points: z.ZodArray<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
            fill: z.ZodEnum<{
                ink: "ink";
                none: "none";
                paper: "paper";
                plate: "plate";
            }>;
            opacity: z.ZodOptional<z.ZodNumber>;
            stroke: z.ZodOptional<z.ZodEnum<{
                hair: "hair";
                ink: "ink";
                mid: "mid";
            }>>;
            width: z.ZodOptional<z.ZodLiteral<1 | 1.5>>;
        }, z.core.$strict>>>;
    }, z.core.$strict>>;
    svg: z.ZodOptional<z.ZodString>;
    alt: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    type: z.ZodLiteral<"dither">;
    height: z.ZodLiteral<220>;
    ramp: z.ZodLiteral<"linear-x">;
    border: z.ZodOptional<z.ZodLiteral<true>>;
    alt: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"mark">;
    w: z.ZodNumber;
    h: z.ZodNumber;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"markSizes">;
    sizes: z.ZodArray<z.ZodNumber>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"matrix">;
    cells: z.ZodArray<z.ZodArray<z.ZodNumber>>;
    caption: z.ZodOptional<z.ZodString>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"logoPlates">;
    items: z.ZodArray<z.ZodObject<{
        asset: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
        mark: z.ZodOptional<z.ZodLiteral<true>>;
        name: z.ZodString;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    type: z.ZodLiteral<"material">;
    materialId: z.ZodString;
    preset: z.ZodOptional<z.ZodString>;
    uniforms: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>>>;
    anchor: z.ZodOptional<z.ZodNumber>;
    twoTone: z.ZodOptional<z.ZodBoolean>;
    plate: z.ZodOptional<z.ZodEnum<{
        "lower-left": "lower-left";
        "lower-right": "lower-right";
        "upper-left": "upper-left";
    }>>;
    asset: z.ZodOptional<z.ZodString>;
    motion: z.ZodOptional<z.ZodObject<{
        play: z.ZodEnum<{
            off: "off";
            show: "show";
        }>;
        speed: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    controls: z.ZodOptional<z.ZodObject<{
        strength: z.ZodOptional<z.ZodNumber>;
        detail: z.ZodOptional<z.ZodNumber>;
        frequency: z.ZodOptional<z.ZodNumber>;
        amplitude: z.ZodOptional<z.ZodNumber>;
        density: z.ZodOptional<z.ZodNumber>;
        brightness: z.ZodOptional<z.ZodNumber>;
        grain: z.ZodOptional<z.ZodNumber>;
        rotation: z.ZodOptional<z.ZodNumber>;
        centerX: z.ZodOptional<z.ZodNumber>;
        centerY: z.ZodOptional<z.ZodNumber>;
        speed: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    palette: z.ZodOptional<z.ZodEnum<{
        custom: "custom";
        kit: "kit";
    }>>;
    height: z.ZodOptional<z.ZodNumber>;
    caption: z.ZodOptional<z.ZodString>;
    captionSize: z.ZodOptional<z.ZodLiteral<15 | 16>>;
    alt: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"box">;
    fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
    stroke: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
    strokeWidth: z.ZodOptional<z.ZodLiteral<0 | 1 | 1.5 | 2>>;
    radius: z.ZodOptional<z.ZodNumber>;
    padding: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodObject<{
        top: z.ZodNumber;
        right: z.ZodNumber;
        bottom: z.ZodNumber;
        left: z.ZodNumber;
    }, z.core.$strict>]>>;
    height: z.ZodOptional<z.ZodNumber>;
    text: z.ZodOptional<z.ZodString>;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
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
    dash: z.ZodOptional<z.ZodEnum<{
        dash: "dash";
        dashDot: "dashDot";
        dot: "dot";
        longDash: "longDash";
        longDashDot: "longDashDot";
        solid: "solid";
    }>>;
    valign: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        middle: "middle";
        top: "top";
    }>>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    autofit: z.ZodOptional<z.ZodEnum<{
        grow: "grow";
        none: "none";
        shrink: "shrink";
    }>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"shape">;
    shape: z.ZodEnum<{
        [x: string]: string;
    }>;
    fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
    stroke: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
    width: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2 | 3 | 4>>;
    radius: z.ZodOptional<z.ZodNumber>;
    arrowheads: z.ZodOptional<z.ZodEnum<{
        both: "both";
        end: "end";
        none: "none";
        start: "start";
    }>>;
    orientation: z.ZodOptional<z.ZodEnum<{
        "diagonal-down": "diagonal-down";
        "diagonal-up": "diagonal-up";
        horizontal: "horizontal";
        vertical: "vertical";
    }>>;
    height: z.ZodOptional<z.ZodNumber>;
    text: z.ZodOptional<z.ZodString>;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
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
    padding: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodObject<{
        top: z.ZodNumber;
        right: z.ZodNumber;
        bottom: z.ZodNumber;
        left: z.ZodNumber;
    }, z.core.$strict>]>>;
    valign: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        middle: "middle";
        top: "top";
    }>>;
    autofit: z.ZodOptional<z.ZodEnum<{
        grow: "grow";
        none: "none";
        shrink: "shrink";
    }>>;
    adjust: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
    dash: z.ZodOptional<z.ZodEnum<{
        dash: "dash";
        dashDot: "dashDot";
        dot: "dot";
        longDash: "longDash";
        longDashDot: "longDashDot";
        solid: "solid";
    }>>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    bend: z.ZodOptional<z.ZodNumber>;
    axis: z.ZodOptional<z.ZodEnum<{
        horizontal: "horizontal";
        "horizontal-vertical": "horizontal-vertical";
        vertical: "vertical";
        "vertical-horizontal": "vertical-horizontal";
    }>>;
    points: z.ZodOptional<z.ZodArray<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>>;
    closed: z.ZodOptional<z.ZodLiteral<true>>;
    lineStart: z.ZodOptional<z.ZodEnum<{
        fillArrow: "fillArrow";
        fillCircle: "fillCircle";
        fillDiamond: "fillDiamond";
        fillSquare: "fillSquare";
        none: "none";
        openArrow: "openArrow";
        openCircle: "openCircle";
        openDiamond: "openDiamond";
        openSquare: "openSquare";
        stealth: "stealth";
    }>>;
    lineEnd: z.ZodOptional<z.ZodEnum<{
        fillArrow: "fillArrow";
        fillCircle: "fillCircle";
        fillDiamond: "fillDiamond";
        fillSquare: "fillSquare";
        none: "none";
        openArrow: "openArrow";
        openCircle: "openCircle";
        openDiamond: "openDiamond";
        openSquare: "openSquare";
        stealth: "stealth";
    }>>;
    connect: z.ZodOptional<z.ZodObject<{
        start: z.ZodOptional<z.ZodObject<{
            block: z.ZodString;
            site: z.ZodNumber;
        }, z.core.$strict>>;
        end: z.ZodOptional<z.ZodObject<{
            block: z.ZodString;
            site: z.ZodNumber;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"rule">;
    orientation: z.ZodEnum<{
        horizontal: "horizontal";
        vertical: "vertical";
    }>;
    length: z.ZodOptional<z.ZodNumber>;
    weight: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2>>;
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
    dash: z.ZodOptional<z.ZodEnum<{
        dash: "dash";
        dashDot: "dashDot";
        dot: "dot";
        longDash: "longDash";
        longDashDot: "longDashDot";
        solid: "solid";
    }>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"text">;
    text: z.ZodString;
    typography: z.ZodOptional<z.ZodObject<{
        size: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            justify: "justify";
            left: "left";
            right: "right";
        }>>;
        tracking: z.ZodOptional<z.ZodNumber>;
        leading: z.ZodOptional<z.ZodNumber>;
        spaceBefore: z.ZodOptional<z.ZodNumber>;
        spaceAfter: z.ZodOptional<z.ZodNumber>;
        columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
        indent: z.ZodOptional<z.ZodNumber>;
        family: z.ZodOptional<z.ZodEnum<{
            "bebas-neue": "bebas-neue";
            "bricolage-grotesque": "bricolage-grotesque";
            "dm-sans": "dm-sans";
            "eb-garamond": "eb-garamond";
            "fira-code": "fira-code";
            fraunces: "fraunces";
            geist: "geist";
            "geist-mono": "geist-mono";
            "ibm-plex-mono": "ibm-plex-mono";
            "ibm-plex-sans": "ibm-plex-sans";
            "instrument-sans": "instrument-sans";
            inter: "inter";
            "jetbrains-mono": "jetbrains-mono";
            lato: "lato";
            "libre-baskerville": "libre-baskerville";
            lora: "lora";
            manrope: "manrope";
            merriweather: "merriweather";
            montserrat: "montserrat";
            newsreader: "newsreader";
            nunito: "nunito";
            "open-sans": "open-sans";
            oswald: "oswald";
            "playfair-display": "playfair-display";
            poppins: "poppins";
            "pt-serif": "pt-serif";
            raleway: "raleway";
            roboto: "roboto";
            "roboto-mono": "roboto-mono";
            "schibsted-grotesk": "schibsted-grotesk";
            "source-sans-3": "source-sans-3";
            "source-serif-4": "source-serif-4";
            "space-grotesk": "space-grotesk";
            "work-sans": "work-sans";
        }>>;
        numerals: z.ZodOptional<z.ZodEnum<{
            tabular: "tabular";
        }>>;
    }, z.core.$strict>>;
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
    outline: z.ZodOptional<z.ZodObject<{
        color: z.ZodNonOptional<z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
        }>, z.ZodTemplateLiteral<`#${string}`>]>>>;
        width: z.ZodLiteral<1 | 1.5 | 2>;
    }, z.core.$strict>>;
    valign: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        middle: "middle";
        top: "top";
    }>>;
    padding: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodObject<{
        top: z.ZodNumber;
        right: z.ZodNumber;
        bottom: z.ZodNumber;
        left: z.ZodNumber;
    }, z.core.$strict>]>>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    autofit: z.ZodOptional<z.ZodEnum<{
        grow: "grow";
        none: "none";
        shrink: "shrink";
    }>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"icon">;
    name: z.ZodEnum<{
        "adjustments-horizontal": "adjustments-horizontal";
        "archive-box": "archive-box";
        "arrow-down-tray": "arrow-down-tray";
        "arrow-right": "arrow-right";
        "arrow-top-right-on-square": "arrow-top-right-on-square";
        "arrow-up": "arrow-up";
        "arrows-right-left": "arrows-right-left";
        "arrows-up-down": "arrows-up-down";
        "bars-3": "bars-3";
        "bars-3-bottom-left": "bars-3-bottom-left";
        "bars-3-bottom-right": "bars-3-bottom-right";
        "bars-3-center-left": "bars-3-center-left";
        beaker: "beaker";
        bell: "bell";
        bolt: "bolt";
        "book-open": "book-open";
        briefcase: "briefcase";
        "building-office-2": "building-office-2";
        "chat-bubble-left-right": "chat-bubble-left-right";
        "check-badge": "check-badge";
        "check-circle": "check-circle";
        "clipboard-document-check": "clipboard-document-check";
        clock: "clock";
        "code-bracket": "code-bracket";
        "cog-6-tooth": "cog-6-tooth";
        "command-line": "command-line";
        cube: "cube";
        "cursor-arrow-rays": "cursor-arrow-rays";
        "device-phone-mobile": "device-phone-mobile";
        "document-text": "document-text";
        envelope: "envelope";
        "exclamation-circle": "exclamation-circle";
        eye: "eye";
        "eye-slash": "eye-slash";
        "finger-print": "finger-print";
        folder: "folder";
        "globe-alt": "globe-alt";
        "gt-mark": "gt-mark";
        home: "home";
        identification: "identification";
        inbox: "inbox";
        key: "key";
        language: "language";
        "list-bullet": "list-bullet";
        "lock-closed": "lock-closed";
        "lock-open": "lock-open";
        "magnifying-glass": "magnifying-glass";
        map: "map";
        newspaper: "newspaper";
        "paint-brush": "paint-brush";
        "pause-circle": "pause-circle";
        "pencil-square": "pencil-square";
        photo: "photo";
        play: "play";
        plus: "plus";
        "presentation-chart-bar": "presentation-chart-bar";
        "rectangle-stack": "rectangle-stack";
        "rocket-launch": "rocket-launch";
        scale: "scale";
        server: "server";
        signal: "signal";
        sparkles: "sparkles";
        "squares-2x2": "squares-2x2";
        star: "star";
        swatch: "swatch";
        "table-cells": "table-cells";
        tag: "tag";
        "user-circle": "user-circle";
        "user-group": "user-group";
        "view-columns": "view-columns";
        "wrench-screwdriver": "wrench-screwdriver";
        "x-circle": "x-circle";
    }>;
    size: z.ZodOptional<z.ZodLiteral<16 | 20 | 24 | 32 | 48 | 64 | 96>>;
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
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    type: z.ZodLiteral<"table">;
    columns: z.ZodArray<z.ZodObject<{
        width: z.ZodOptional<z.ZodNumber>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            left: "left";
            right: "right";
        }>>;
        fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
    }, z.core.$strict>>;
    rows: z.ZodArray<z.ZodObject<{
        cells: z.ZodArray<z.ZodString>;
        header: z.ZodOptional<z.ZodLiteral<true>>;
        height: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    valign: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        middle: "middle";
        top: "top";
    }>>;
    border: z.ZodOptional<z.ZodObject<{
        weight: z.ZodLiteral<0 | 1 | 1.5 | 2>;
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
        dash: z.ZodOptional<z.ZodEnum<{
            dash: "dash";
            dashDot: "dashDot";
            dot: "dot";
            longDash: "longDash";
            longDashDot: "longDashDot";
            solid: "solid";
        }>>;
    }, z.core.$strict>>;
    size: z.ZodOptional<z.ZodLiteral<15 | 16 | 17 | 18 | 20>>;
    spans: z.ZodOptional<z.ZodArray<z.ZodObject<{
        row: z.ZodNumber;
        column: z.ZodNumber;
        rows: z.ZodNumber;
        columns: z.ZodNumber;
    }, z.core.$strict>>>;
    cells: z.ZodOptional<z.ZodArray<z.ZodObject<{
        row: z.ZodNumber;
        column: z.ZodNumber;
        fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
        border: z.ZodOptional<z.ZodObject<{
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
            weight: z.ZodOptional<z.ZodLiteral<0 | 1 | 1.5 | 2>>;
            dash: z.ZodOptional<z.ZodEnum<{
                dash: "dash";
                dashDot: "dashDot";
                dot: "dot";
                longDash: "longDash";
                longDashDot: "longDashDot";
                solid: "solid";
            }>>;
        }, z.core.$strict>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            left: "left";
            right: "right";
        }>>;
    }, z.core.$strict>>>;
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    type: z.ZodLiteral<"chart">;
    kind: z.ZodEnum<{
        bar: "bar";
        column: "column";
        line: "line";
        pie: "pie";
    }>;
    categories: z.ZodArray<z.ZodString>;
    series: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        values: z.ZodArray<z.ZodNumber>;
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
    }, z.core.$strict>>;
    title: z.ZodOptional<z.ZodString>;
    legend: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        left: "left";
        none: "none";
        right: "right";
        top: "top";
    }>>;
    numberFormat: z.ZodOptional<z.ZodEnum<{
        currency: "currency";
        percent: "percent";
        plain: "plain";
        thousands: "thousands";
    }>>;
    labels: z.ZodOptional<z.ZodLiteral<true>>;
    height: z.ZodOptional<z.ZodNumber>;
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    trim: z.ZodOptional<z.ZodObject<{
        left: z.ZodNumber;
        right: z.ZodNumber;
        top: z.ZodNumber;
        bottom: z.ZodNumber;
    }, z.core.$strict>>;
    mask: z.ZodOptional<z.ZodString>;
    adjust: z.ZodOptional<z.ZodObject<{
        transparency: z.ZodOptional<z.ZodNumber>;
        brightness: z.ZodOptional<z.ZodNumber>;
        contrast: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    frame: z.ZodOptional<z.ZodObject<{
        weight: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2 | 3 | 4 | 8 | 12>>;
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
        dash: z.ZodOptional<z.ZodEnum<{
            dash: "dash";
            dashDot: "dashDot";
            dot: "dot";
            longDash: "longDash";
            longDashDot: "longDashDot";
            solid: "solid";
        }>>;
    }, z.core.$strict>>;
    shadow: z.ZodOptional<z.ZodObject<{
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
        opacity: z.ZodOptional<z.ZodNumber>;
        angle: z.ZodOptional<z.ZodNumber>;
        distance: z.ZodOptional<z.ZodNumber>;
        blur: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    dither: z.ZodOptional<z.ZodObject<{
        pattern: z.ZodEnum<{
            bayer4: "bayer4";
            bayer8: "bayer8";
            blue64: "blue64";
            halftone: "halftone";
            random: "random";
        }>;
        tone: z.ZodOptional<z.ZodEnum<{
            original: "original";
            three: "three";
            two: "two";
        }>>;
        steps: z.ZodOptional<z.ZodNumber>;
        cell: z.ZodOptional<z.ZodLiteral<1 | 2 | 3 | 4>>;
        strength: z.ZodOptional<z.ZodNumber>;
        black: z.ZodOptional<z.ZodNumber>;
        white: z.ZodOptional<z.ZodNumber>;
        gamma: z.ZodOptional<z.ZodNumber>;
        invert: z.ZodOptional<z.ZodBoolean>;
        polarity: z.ZodOptional<z.ZodEnum<{
            auto: "auto";
            "dark-ground": "dark-ground";
            "light-ground": "light-ground";
            same: "same";
        }>>;
        blur: z.ZodOptional<z.ZodNumber>;
        minFilter: z.ZodOptional<z.ZodNumber>;
        channel: z.ZodOptional<z.ZodEnum<{
            b: "b";
            g: "g";
            gray: "gray";
            r: "r";
        }>>;
        seed: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    type: z.ZodLiteral<"picture">;
    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
    position: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        center: "center";
        top: "top";
    }>>;
    side: z.ZodOptional<z.ZodEnum<{
        "lower-left": "lower-left";
        "lower-right": "lower-right";
        "upper-left": "upper-left";
    }>>;
}, z.core.$strict>, z.ZodObject<{
    id: z.ZodString;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
    pos: z.ZodOptional<z.ZodObject<{
        x: z.ZodNumber;
        y: z.ZodNumber;
        w: z.ZodNumber;
        h: z.ZodNumber;
        z: z.ZodOptional<z.ZodNumber>;
        rotate: z.ZodOptional<z.ZodNumber>;
        flip: z.ZodOptional<z.ZodEnum<{
            h: "h";
            hv: "hv";
            v: "v";
        }>>;
        group: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
        slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
            first: "first";
            last: "last";
            next: "next";
            previous: "previous";
        }>]>;
    }, z.core.$strict>]>>;
    alt: z.ZodOptional<z.ZodString>;
    type: z.ZodLiteral<"html">;
    css: z.ZodString;
    html: z.ZodString;
    note: z.ZodString;
    htmlSanitized: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strict>], "type">;
/** The concrete object schema for one block type, for the inspector and the catalog. */
export declare const BLOCK_SCHEMAS: {
    readonly heading: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"heading">;
        level: z.ZodEnum<{
            big: "big";
            h1: "h1";
            h2: "h2";
            title: "title";
        }>;
        text: z.ZodString;
        marginTop: z.ZodOptional<z.ZodNumber>;
        marginBottom: z.ZodOptional<z.ZodLiteral<0 | 18>>;
        typography: z.ZodOptional<z.ZodObject<{
            size: z.ZodOptional<z.ZodNumber>;
            weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
            align: z.ZodOptional<z.ZodEnum<{
                center: "center";
                justify: "justify";
                left: "left";
                right: "right";
            }>>;
            tracking: z.ZodOptional<z.ZodNumber>;
            leading: z.ZodOptional<z.ZodNumber>;
            spaceBefore: z.ZodOptional<z.ZodNumber>;
            spaceAfter: z.ZodOptional<z.ZodNumber>;
            columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
            indent: z.ZodOptional<z.ZodNumber>;
            family: z.ZodOptional<z.ZodEnum<{
                "bebas-neue": "bebas-neue";
                "bricolage-grotesque": "bricolage-grotesque";
                "dm-sans": "dm-sans";
                "eb-garamond": "eb-garamond";
                "fira-code": "fira-code";
                fraunces: "fraunces";
                geist: "geist";
                "geist-mono": "geist-mono";
                "ibm-plex-mono": "ibm-plex-mono";
                "ibm-plex-sans": "ibm-plex-sans";
                "instrument-sans": "instrument-sans";
                inter: "inter";
                "jetbrains-mono": "jetbrains-mono";
                lato: "lato";
                "libre-baskerville": "libre-baskerville";
                lora: "lora";
                manrope: "manrope";
                merriweather: "merriweather";
                montserrat: "montserrat";
                newsreader: "newsreader";
                nunito: "nunito";
                "open-sans": "open-sans";
                oswald: "oswald";
                "playfair-display": "playfair-display";
                poppins: "poppins";
                "pt-serif": "pt-serif";
                raleway: "raleway";
                roboto: "roboto";
                "roboto-mono": "roboto-mono";
                "schibsted-grotesk": "schibsted-grotesk";
                "source-sans-3": "source-sans-3";
                "source-serif-4": "source-serif-4";
                "space-grotesk": "space-grotesk";
                "work-sans": "work-sans";
            }>>;
            numerals: z.ZodOptional<z.ZodEnum<{
                tabular: "tabular";
            }>>;
        }, z.core.$strict>>;
        autofit: z.ZodOptional<z.ZodEnum<{
            grow: "grow";
            none: "none";
            shrink: "shrink";
        }>>;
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
    }, z.core.$strict>;
    readonly paragraph: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"paragraph">;
        text: z.ZodString;
        role: z.ZodOptional<z.ZodEnum<{
            body: "body";
            cap: "cap";
            lead: "lead";
        }>>;
        tone: z.ZodOptional<z.ZodEnum<{
            ink: "ink";
            muted: "muted";
        }>>;
        measure: z.ZodOptional<z.ZodNumber>;
        marginTop: z.ZodOptional<z.ZodNumber>;
        typography: z.ZodOptional<z.ZodObject<{
            size: z.ZodOptional<z.ZodNumber>;
            weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
            align: z.ZodOptional<z.ZodEnum<{
                center: "center";
                justify: "justify";
                left: "left";
                right: "right";
            }>>;
            tracking: z.ZodOptional<z.ZodNumber>;
            leading: z.ZodOptional<z.ZodNumber>;
            spaceBefore: z.ZodOptional<z.ZodNumber>;
            spaceAfter: z.ZodOptional<z.ZodNumber>;
            columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
            indent: z.ZodOptional<z.ZodNumber>;
            family: z.ZodOptional<z.ZodEnum<{
                "bebas-neue": "bebas-neue";
                "bricolage-grotesque": "bricolage-grotesque";
                "dm-sans": "dm-sans";
                "eb-garamond": "eb-garamond";
                "fira-code": "fira-code";
                fraunces: "fraunces";
                geist: "geist";
                "geist-mono": "geist-mono";
                "ibm-plex-mono": "ibm-plex-mono";
                "ibm-plex-sans": "ibm-plex-sans";
                "instrument-sans": "instrument-sans";
                inter: "inter";
                "jetbrains-mono": "jetbrains-mono";
                lato: "lato";
                "libre-baskerville": "libre-baskerville";
                lora: "lora";
                manrope: "manrope";
                merriweather: "merriweather";
                montserrat: "montserrat";
                newsreader: "newsreader";
                nunito: "nunito";
                "open-sans": "open-sans";
                oswald: "oswald";
                "playfair-display": "playfair-display";
                poppins: "poppins";
                "pt-serif": "pt-serif";
                raleway: "raleway";
                roboto: "roboto";
                "roboto-mono": "roboto-mono";
                "schibsted-grotesk": "schibsted-grotesk";
                "source-sans-3": "source-sans-3";
                "source-serif-4": "source-serif-4";
                "space-grotesk": "space-grotesk";
                "work-sans": "work-sans";
            }>>;
            numerals: z.ZodOptional<z.ZodEnum<{
                tabular: "tabular";
            }>>;
        }, z.core.$strict>>;
        autofit: z.ZodOptional<z.ZodEnum<{
            grow: "grow";
            none: "none";
            shrink: "shrink";
        }>>;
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
    }, z.core.$strict>;
    readonly credit: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"credit">;
        text: z.ZodString;
    }, z.core.$strict>;
    readonly rows: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"rows">;
        key: z.ZodLiteral<90 | 120 | 150 | 180 | 190 | 200 | 220 | 240 | 250 | 300>;
        tight: z.ZodOptional<z.ZodBoolean>;
        links: z.ZodOptional<z.ZodBoolean>;
        minRowHeight: z.ZodOptional<z.ZodNumber>;
        items: z.ZodArray<z.ZodObject<{
            key: z.ZodString;
            icon: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "adjustments-horizontal": "adjustments-horizontal";
                    "archive-box": "archive-box";
                    "arrow-down-tray": "arrow-down-tray";
                    "arrow-right": "arrow-right";
                    "arrow-top-right-on-square": "arrow-top-right-on-square";
                    "arrow-up": "arrow-up";
                    "arrows-right-left": "arrows-right-left";
                    "arrows-up-down": "arrows-up-down";
                    "bars-3": "bars-3";
                    "bars-3-bottom-left": "bars-3-bottom-left";
                    "bars-3-bottom-right": "bars-3-bottom-right";
                    "bars-3-center-left": "bars-3-center-left";
                    beaker: "beaker";
                    bell: "bell";
                    bolt: "bolt";
                    "book-open": "book-open";
                    briefcase: "briefcase";
                    "building-office-2": "building-office-2";
                    "chat-bubble-left-right": "chat-bubble-left-right";
                    "check-badge": "check-badge";
                    "check-circle": "check-circle";
                    "clipboard-document-check": "clipboard-document-check";
                    clock: "clock";
                    "code-bracket": "code-bracket";
                    "cog-6-tooth": "cog-6-tooth";
                    "command-line": "command-line";
                    cube: "cube";
                    "cursor-arrow-rays": "cursor-arrow-rays";
                    "device-phone-mobile": "device-phone-mobile";
                    "document-text": "document-text";
                    envelope: "envelope";
                    "exclamation-circle": "exclamation-circle";
                    eye: "eye";
                    "eye-slash": "eye-slash";
                    "finger-print": "finger-print";
                    folder: "folder";
                    "globe-alt": "globe-alt";
                    "gt-mark": "gt-mark";
                    home: "home";
                    identification: "identification";
                    inbox: "inbox";
                    key: "key";
                    language: "language";
                    "list-bullet": "list-bullet";
                    "lock-closed": "lock-closed";
                    "lock-open": "lock-open";
                    "magnifying-glass": "magnifying-glass";
                    map: "map";
                    newspaper: "newspaper";
                    "paint-brush": "paint-brush";
                    "pause-circle": "pause-circle";
                    "pencil-square": "pencil-square";
                    photo: "photo";
                    play: "play";
                    plus: "plus";
                    "presentation-chart-bar": "presentation-chart-bar";
                    "rectangle-stack": "rectangle-stack";
                    "rocket-launch": "rocket-launch";
                    scale: "scale";
                    server: "server";
                    signal: "signal";
                    sparkles: "sparkles";
                    "squares-2x2": "squares-2x2";
                    star: "star";
                    swatch: "swatch";
                    "table-cells": "table-cells";
                    tag: "tag";
                    "user-circle": "user-circle";
                    "user-group": "user-group";
                    "view-columns": "view-columns";
                    "wrench-screwdriver": "wrench-screwdriver";
                    "x-circle": "x-circle";
                }>;
                color: z.ZodOptional<z.ZodEnum<{
                    info: "info";
                    no: "no";
                    ok: "ok";
                    warn: "warn";
                }>>;
            }, z.core.$strict>>;
            value: z.ZodString;
            ext: z.ZodOptional<z.ZodLiteral<true>>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly plain: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"plain">;
        size: z.ZodOptional<z.ZodLiteral<20 | 22 | 24>>;
        numbered: z.ZodOptional<z.ZodLiteral<true>>;
        marker: z.ZodOptional<z.ZodEnum<{
            bullet: "bullet";
            number: "number";
            rule: "rule";
        }>>;
        preset: z.ZodOptional<z.ZodEnum<{
            "arrow-diamond-disc": "arrow-diamond-disc";
            "arrow3d-circle-square": "arrow3d-circle-square";
            checkbox: "checkbox";
            "diamond-circle-square": "diamond-circle-square";
            "diamondx-arrow3d-square": "diamondx-arrow3d-square";
            "diamondx-hollowdiamond-square": "diamondx-hollowdiamond-square";
            "digit-alpha-roman": "digit-alpha-roman";
            "digit-alpha-roman-parens": "digit-alpha-roman-parens";
            "digit-nested": "digit-nested";
            "disc-circle-square": "disc-circle-square";
            "lefttriangle-diamond-disc": "lefttriangle-diamond-disc";
            "star-circle-square": "star-circle-square";
            "upperalpha-alpha-roman": "upperalpha-alpha-roman";
            "upperroman-upperalpha-digit": "upperroman-upperalpha-digit";
            "zerodigit-alpha-roman": "zerodigit-alpha-roman";
        }>>;
        typography: z.ZodOptional<z.ZodObject<{
            size: z.ZodOptional<z.ZodNumber>;
            weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
            align: z.ZodOptional<z.ZodEnum<{
                center: "center";
                justify: "justify";
                left: "left";
                right: "right";
            }>>;
            tracking: z.ZodOptional<z.ZodNumber>;
            leading: z.ZodOptional<z.ZodNumber>;
            spaceBefore: z.ZodOptional<z.ZodNumber>;
            spaceAfter: z.ZodOptional<z.ZodNumber>;
            columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
            indent: z.ZodOptional<z.ZodNumber>;
            family: z.ZodOptional<z.ZodEnum<{
                "bebas-neue": "bebas-neue";
                "bricolage-grotesque": "bricolage-grotesque";
                "dm-sans": "dm-sans";
                "eb-garamond": "eb-garamond";
                "fira-code": "fira-code";
                fraunces: "fraunces";
                geist: "geist";
                "geist-mono": "geist-mono";
                "ibm-plex-mono": "ibm-plex-mono";
                "ibm-plex-sans": "ibm-plex-sans";
                "instrument-sans": "instrument-sans";
                inter: "inter";
                "jetbrains-mono": "jetbrains-mono";
                lato: "lato";
                "libre-baskerville": "libre-baskerville";
                lora: "lora";
                manrope: "manrope";
                merriweather: "merriweather";
                montserrat: "montserrat";
                newsreader: "newsreader";
                nunito: "nunito";
                "open-sans": "open-sans";
                oswald: "oswald";
                "playfair-display": "playfair-display";
                poppins: "poppins";
                "pt-serif": "pt-serif";
                raleway: "raleway";
                roboto: "roboto";
                "roboto-mono": "roboto-mono";
                "schibsted-grotesk": "schibsted-grotesk";
                "source-sans-3": "source-sans-3";
                "source-serif-4": "source-serif-4";
                "space-grotesk": "space-grotesk";
                "work-sans": "work-sans";
            }>>;
            numerals: z.ZodOptional<z.ZodEnum<{
                tabular: "tabular";
            }>>;
        }, z.core.$strict>>;
        items: z.ZodArray<z.ZodObject<{
            text: z.ZodString;
            icon: z.ZodOptional<z.ZodObject<{
                name: z.ZodEnum<{
                    "adjustments-horizontal": "adjustments-horizontal";
                    "archive-box": "archive-box";
                    "arrow-down-tray": "arrow-down-tray";
                    "arrow-right": "arrow-right";
                    "arrow-top-right-on-square": "arrow-top-right-on-square";
                    "arrow-up": "arrow-up";
                    "arrows-right-left": "arrows-right-left";
                    "arrows-up-down": "arrows-up-down";
                    "bars-3": "bars-3";
                    "bars-3-bottom-left": "bars-3-bottom-left";
                    "bars-3-bottom-right": "bars-3-bottom-right";
                    "bars-3-center-left": "bars-3-center-left";
                    beaker: "beaker";
                    bell: "bell";
                    bolt: "bolt";
                    "book-open": "book-open";
                    briefcase: "briefcase";
                    "building-office-2": "building-office-2";
                    "chat-bubble-left-right": "chat-bubble-left-right";
                    "check-badge": "check-badge";
                    "check-circle": "check-circle";
                    "clipboard-document-check": "clipboard-document-check";
                    clock: "clock";
                    "code-bracket": "code-bracket";
                    "cog-6-tooth": "cog-6-tooth";
                    "command-line": "command-line";
                    cube: "cube";
                    "cursor-arrow-rays": "cursor-arrow-rays";
                    "device-phone-mobile": "device-phone-mobile";
                    "document-text": "document-text";
                    envelope: "envelope";
                    "exclamation-circle": "exclamation-circle";
                    eye: "eye";
                    "eye-slash": "eye-slash";
                    "finger-print": "finger-print";
                    folder: "folder";
                    "globe-alt": "globe-alt";
                    "gt-mark": "gt-mark";
                    home: "home";
                    identification: "identification";
                    inbox: "inbox";
                    key: "key";
                    language: "language";
                    "list-bullet": "list-bullet";
                    "lock-closed": "lock-closed";
                    "lock-open": "lock-open";
                    "magnifying-glass": "magnifying-glass";
                    map: "map";
                    newspaper: "newspaper";
                    "paint-brush": "paint-brush";
                    "pause-circle": "pause-circle";
                    "pencil-square": "pencil-square";
                    photo: "photo";
                    play: "play";
                    plus: "plus";
                    "presentation-chart-bar": "presentation-chart-bar";
                    "rectangle-stack": "rectangle-stack";
                    "rocket-launch": "rocket-launch";
                    scale: "scale";
                    server: "server";
                    signal: "signal";
                    sparkles: "sparkles";
                    "squares-2x2": "squares-2x2";
                    star: "star";
                    swatch: "swatch";
                    "table-cells": "table-cells";
                    tag: "tag";
                    "user-circle": "user-circle";
                    "user-group": "user-group";
                    "view-columns": "view-columns";
                    "wrench-screwdriver": "wrench-screwdriver";
                    "x-circle": "x-circle";
                }>;
                color: z.ZodOptional<z.ZodEnum<{
                    info: "info";
                    no: "no";
                    ok: "ok";
                    warn: "warn";
                }>>;
            }, z.core.$strict>>;
            no: z.ZodOptional<z.ZodLiteral<true>>;
            level: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly refs: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"refs">;
        items: z.ZodArray<z.ZodString>;
    }, z.core.$strict>;
    readonly say: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"say">;
        items: z.ZodArray<z.ZodObject<{
            quote: z.ZodString;
            note: z.ZodOptional<z.ZodString>;
            no: z.ZodOptional<z.ZodLiteral<true>>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly scales: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"scales">;
        centerTick: z.ZodOptional<z.ZodBoolean>;
        items: z.ZodArray<z.ZodObject<{
            left: z.ZodString;
            right: z.ZodString;
            value: z.ZodNumber;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly spec: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"spec">;
        weights: z.ZodArray<z.ZodLiteral<300 | 400 | 500 | 600 | 700 | 800>>;
        sample: z.ZodString;
        textRow: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly lang: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"lang">;
        items: z.ZodArray<z.ZodObject<{
            script: z.ZodString;
            text: z.ZodString;
            label: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly ladder: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"ladder">;
        rows: z.ZodArray<z.ZodObject<{
            size: z.ZodNumber;
            label: z.ZodString;
        }, z.core.$strict>>;
        valueWidth: z.ZodOptional<z.ZodLiteral<200 | 320>>;
    }, z.core.$strict>;
    readonly swatches: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"swatches">;
        items: z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            value: z.ZodString;
            plate: z.ZodEnum<{
                ink: "ink";
                outline: "outline";
                paper: "paper";
                raised: "raised";
                ti: "ti";
            }>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly shot: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        trim: z.ZodOptional<z.ZodObject<{
            left: z.ZodNumber;
            right: z.ZodNumber;
            top: z.ZodNumber;
            bottom: z.ZodNumber;
        }, z.core.$strict>>;
        mask: z.ZodOptional<z.ZodString>;
        adjust: z.ZodOptional<z.ZodObject<{
            transparency: z.ZodOptional<z.ZodNumber>;
            brightness: z.ZodOptional<z.ZodNumber>;
            contrast: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        frame: z.ZodOptional<z.ZodObject<{
            weight: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2 | 3 | 4 | 8 | 12>>;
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
            dash: z.ZodOptional<z.ZodEnum<{
                dash: "dash";
                dashDot: "dashDot";
                dot: "dot";
                longDash: "longDash";
                longDashDot: "longDashDot";
                solid: "solid";
            }>>;
        }, z.core.$strict>>;
        shadow: z.ZodOptional<z.ZodObject<{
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
            opacity: z.ZodOptional<z.ZodNumber>;
            angle: z.ZodOptional<z.ZodNumber>;
            distance: z.ZodOptional<z.ZodNumber>;
            blur: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        dither: z.ZodOptional<z.ZodObject<{
            pattern: z.ZodEnum<{
                bayer4: "bayer4";
                bayer8: "bayer8";
                blue64: "blue64";
                halftone: "halftone";
                random: "random";
            }>;
            tone: z.ZodOptional<z.ZodEnum<{
                original: "original";
                three: "three";
                two: "two";
            }>>;
            steps: z.ZodOptional<z.ZodNumber>;
            cell: z.ZodOptional<z.ZodLiteral<1 | 2 | 3 | 4>>;
            strength: z.ZodOptional<z.ZodNumber>;
            black: z.ZodOptional<z.ZodNumber>;
            white: z.ZodOptional<z.ZodNumber>;
            gamma: z.ZodOptional<z.ZodNumber>;
            invert: z.ZodOptional<z.ZodBoolean>;
            polarity: z.ZodOptional<z.ZodEnum<{
                auto: "auto";
                "dark-ground": "dark-ground";
                "light-ground": "light-ground";
                same: "same";
            }>>;
            blur: z.ZodOptional<z.ZodNumber>;
            minFilter: z.ZodOptional<z.ZodNumber>;
            channel: z.ZodOptional<z.ZodEnum<{
                b: "b";
                g: "g";
                gray: "gray";
                r: "r";
            }>>;
            seed: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        type: z.ZodLiteral<"shot">;
        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
        fit: z.ZodOptional<z.ZodEnum<{
            fit: "fit";
            width: "width";
        }>>;
        aspect: z.ZodOptional<z.ZodString>;
        crop: z.ZodOptional<z.ZodEnum<{
            center: "center";
            top: "top";
        }>>;
        caption: z.ZodOptional<z.ZodString>;
        captionSize: z.ZodOptional<z.ZodLiteral<15 | 16>>;
        width: z.ZodOptional<z.ZodNumber>;
        border: z.ZodOptional<z.ZodBoolean>;
    }, z.core.$strict>;
    readonly pair: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"pair">;
        ratio: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"1/1">, z.ZodObject<{
            left: z.ZodNumber;
            right: z.ZodNumber;
        }, z.core.$strict>]>>;
        gap: z.ZodOptional<z.ZodLiteral<28 | 40>>;
        captionSize: z.ZodOptional<z.ZodLiteral<15 | 16>>;
        figures: z.ZodArray<z.ZodObject<{
            assets: z.ZodArray<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
            caption: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly tiles: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"tiles">;
        columns: z.ZodLiteral<4 | 5 | 6>;
        aspect: z.ZodEnum<{
            "1/1": "1/1";
            "16/10": "16/10";
            "16/9": "16/9";
        }>;
        labelSize: z.ZodOptional<z.ZodLiteral<15 | 20>>;
        items: z.ZodArray<z.ZodObject<{
            asset: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
            label: z.ZodOptional<z.ZodString>;
            sub: z.ZodOptional<z.ZodString>;
            marker: z.ZodOptional<z.ZodLiteral<true>>;
        }, z.core.$strict>>;
        more: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly details: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"details">;
        columns: z.ZodLiteral<3>;
        rowHeights: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
        items: z.ZodArray<z.ZodObject<{
            asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
            caption: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly board: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"board">;
        columns: z.ZodTuple<[z.ZodLiteral<128>, z.ZodLiteral<250>, z.ZodLiteral<200>, z.ZodLiteral<"fr">], null>;
        rows: z.ZodArray<z.ZodObject<{
            asset: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
            name: z.ZodString;
            address: z.ZodOptional<z.ZodString>;
            state: z.ZodObject<{
                name: z.ZodEnum<{
                    "adjustments-horizontal": "adjustments-horizontal";
                    "archive-box": "archive-box";
                    "arrow-down-tray": "arrow-down-tray";
                    "arrow-right": "arrow-right";
                    "arrow-top-right-on-square": "arrow-top-right-on-square";
                    "arrow-up": "arrow-up";
                    "arrows-right-left": "arrows-right-left";
                    "arrows-up-down": "arrows-up-down";
                    "bars-3": "bars-3";
                    "bars-3-bottom-left": "bars-3-bottom-left";
                    "bars-3-bottom-right": "bars-3-bottom-right";
                    "bars-3-center-left": "bars-3-center-left";
                    beaker: "beaker";
                    bell: "bell";
                    bolt: "bolt";
                    "book-open": "book-open";
                    briefcase: "briefcase";
                    "building-office-2": "building-office-2";
                    "chat-bubble-left-right": "chat-bubble-left-right";
                    "check-badge": "check-badge";
                    "check-circle": "check-circle";
                    "clipboard-document-check": "clipboard-document-check";
                    clock: "clock";
                    "code-bracket": "code-bracket";
                    "cog-6-tooth": "cog-6-tooth";
                    "command-line": "command-line";
                    cube: "cube";
                    "cursor-arrow-rays": "cursor-arrow-rays";
                    "device-phone-mobile": "device-phone-mobile";
                    "document-text": "document-text";
                    envelope: "envelope";
                    "exclamation-circle": "exclamation-circle";
                    eye: "eye";
                    "eye-slash": "eye-slash";
                    "finger-print": "finger-print";
                    folder: "folder";
                    "globe-alt": "globe-alt";
                    "gt-mark": "gt-mark";
                    home: "home";
                    identification: "identification";
                    inbox: "inbox";
                    key: "key";
                    language: "language";
                    "list-bullet": "list-bullet";
                    "lock-closed": "lock-closed";
                    "lock-open": "lock-open";
                    "magnifying-glass": "magnifying-glass";
                    map: "map";
                    newspaper: "newspaper";
                    "paint-brush": "paint-brush";
                    "pause-circle": "pause-circle";
                    "pencil-square": "pencil-square";
                    photo: "photo";
                    play: "play";
                    plus: "plus";
                    "presentation-chart-bar": "presentation-chart-bar";
                    "rectangle-stack": "rectangle-stack";
                    "rocket-launch": "rocket-launch";
                    scale: "scale";
                    server: "server";
                    signal: "signal";
                    sparkles: "sparkles";
                    "squares-2x2": "squares-2x2";
                    star: "star";
                    swatch: "swatch";
                    "table-cells": "table-cells";
                    tag: "tag";
                    "user-circle": "user-circle";
                    "user-group": "user-group";
                    "view-columns": "view-columns";
                    "wrench-screwdriver": "wrench-screwdriver";
                    "x-circle": "x-circle";
                }>;
                color: z.ZodOptional<z.ZodEnum<{
                    info: "info";
                    no: "no";
                    ok: "ok";
                    warn: "warn";
                }>>;
            }, z.core.$strict>;
            note: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly composite: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"composite">;
        tracks: z.ZodString;
        gap: z.ZodOptional<z.ZodNumber>;
        justify: z.ZodOptional<z.ZodEnum<{
            "space-between": "space-between";
            start: "start";
        }>>;
        align: z.ZodOptional<z.ZodEnum<{
            center: "center";
            end: "end";
            start: "start";
            stretch: "stretch";
        }>>;
        caption: z.ZodOptional<z.ZodString>;
        captionSize: z.ZodOptional<z.ZodLiteral<15 | 16>>;
        cells: z.ZodArray<z.ZodObject<{
            blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
            span: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly panel: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"panel">;
        code: z.ZodString;
        size: z.ZodOptional<z.ZodLiteral<15 | 17>>;
        pre: z.ZodOptional<z.ZodBoolean>;
        term: z.ZodOptional<z.ZodBoolean>;
        marks: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>;
    readonly dia: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        type: z.ZodLiteral<"dia">;
        fit: z.ZodUnion<readonly [z.ZodLiteral<"slot">, z.ZodObject<{
            viewBox: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
        }, z.core.$strict>]>;
        data: z.ZodOptional<z.ZodObject<{
            w: z.ZodNumber;
            h: z.ZodNumber;
            lines: z.ZodArray<z.ZodObject<{
                x1: z.ZodNumber;
                y1: z.ZodNumber;
                x2: z.ZodNumber;
                y2: z.ZodNumber;
                stroke: z.ZodEnum<{
                    hair: "hair";
                    ink: "ink";
                    mid: "mid";
                }>;
                width: z.ZodOptional<z.ZodLiteral<1 | 1.5>>;
            }, z.core.$strict>>;
            rects: z.ZodArray<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                w: z.ZodNumber;
                h: z.ZodNumber;
                fill: z.ZodEnum<{
                    ink: "ink";
                    none: "none";
                    paper: "paper";
                    plate: "plate";
                }>;
                stroke: z.ZodOptional<z.ZodEnum<{
                    hair: "hair";
                    ink: "ink";
                    mid: "mid";
                }>>;
                opacity: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>>;
            markers: z.ZodArray<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
            }, z.core.$strict>>;
            texts: z.ZodArray<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                text: z.ZodString;
                size: z.ZodLiteral<18 | 20 | 26>;
                anchor: z.ZodOptional<z.ZodEnum<{
                    end: "end";
                    middle: "middle";
                    start: "start";
                }>>;
            }, z.core.$strict>>;
            icons: z.ZodArray<z.ZodObject<{
                name: z.ZodEnum<{
                    "adjustments-horizontal": "adjustments-horizontal";
                    "archive-box": "archive-box";
                    "arrow-down-tray": "arrow-down-tray";
                    "arrow-right": "arrow-right";
                    "arrow-top-right-on-square": "arrow-top-right-on-square";
                    "arrow-up": "arrow-up";
                    "arrows-right-left": "arrows-right-left";
                    "arrows-up-down": "arrows-up-down";
                    "bars-3": "bars-3";
                    "bars-3-bottom-left": "bars-3-bottom-left";
                    "bars-3-bottom-right": "bars-3-bottom-right";
                    "bars-3-center-left": "bars-3-center-left";
                    beaker: "beaker";
                    bell: "bell";
                    bolt: "bolt";
                    "book-open": "book-open";
                    briefcase: "briefcase";
                    "building-office-2": "building-office-2";
                    "chat-bubble-left-right": "chat-bubble-left-right";
                    "check-badge": "check-badge";
                    "check-circle": "check-circle";
                    "clipboard-document-check": "clipboard-document-check";
                    clock: "clock";
                    "code-bracket": "code-bracket";
                    "cog-6-tooth": "cog-6-tooth";
                    "command-line": "command-line";
                    cube: "cube";
                    "cursor-arrow-rays": "cursor-arrow-rays";
                    "device-phone-mobile": "device-phone-mobile";
                    "document-text": "document-text";
                    envelope: "envelope";
                    "exclamation-circle": "exclamation-circle";
                    eye: "eye";
                    "eye-slash": "eye-slash";
                    "finger-print": "finger-print";
                    folder: "folder";
                    "globe-alt": "globe-alt";
                    "gt-mark": "gt-mark";
                    home: "home";
                    identification: "identification";
                    inbox: "inbox";
                    key: "key";
                    language: "language";
                    "list-bullet": "list-bullet";
                    "lock-closed": "lock-closed";
                    "lock-open": "lock-open";
                    "magnifying-glass": "magnifying-glass";
                    map: "map";
                    newspaper: "newspaper";
                    "paint-brush": "paint-brush";
                    "pause-circle": "pause-circle";
                    "pencil-square": "pencil-square";
                    photo: "photo";
                    play: "play";
                    plus: "plus";
                    "presentation-chart-bar": "presentation-chart-bar";
                    "rectangle-stack": "rectangle-stack";
                    "rocket-launch": "rocket-launch";
                    scale: "scale";
                    server: "server";
                    signal: "signal";
                    sparkles: "sparkles";
                    "squares-2x2": "squares-2x2";
                    star: "star";
                    swatch: "swatch";
                    "table-cells": "table-cells";
                    tag: "tag";
                    "user-circle": "user-circle";
                    "user-group": "user-group";
                    "view-columns": "view-columns";
                    "wrench-screwdriver": "wrench-screwdriver";
                    "x-circle": "x-circle";
                }>;
                x: z.ZodNumber;
                y: z.ZodNumber;
                size: z.ZodLiteral<20 | 24>;
                color: z.ZodOptional<z.ZodEnum<{
                    info: "info";
                    no: "no";
                    ok: "ok";
                    warn: "warn";
                }>>;
            }, z.core.$strict>>;
            marks: z.ZodArray<z.ZodObject<{
                x: z.ZodNumber;
                y: z.ZodNumber;
                w: z.ZodNumber;
                h: z.ZodNumber;
                iso: z.ZodOptional<z.ZodLiteral<true>>;
            }, z.core.$strict>>;
            polygons: z.ZodOptional<z.ZodArray<z.ZodObject<{
                points: z.ZodArray<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
                fill: z.ZodEnum<{
                    ink: "ink";
                    none: "none";
                    paper: "paper";
                    plate: "plate";
                }>;
                opacity: z.ZodOptional<z.ZodNumber>;
                stroke: z.ZodOptional<z.ZodEnum<{
                    hair: "hair";
                    ink: "ink";
                    mid: "mid";
                }>>;
                width: z.ZodOptional<z.ZodLiteral<1 | 1.5>>;
            }, z.core.$strict>>>;
        }, z.core.$strict>>;
        svg: z.ZodOptional<z.ZodString>;
        alt: z.ZodString;
    }, z.core.$strict>;
    readonly dither: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        type: z.ZodLiteral<"dither">;
        height: z.ZodLiteral<220>;
        ramp: z.ZodLiteral<"linear-x">;
        border: z.ZodOptional<z.ZodLiteral<true>>;
        alt: z.ZodString;
    }, z.core.$strict>;
    readonly mark: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"mark">;
        w: z.ZodNumber;
        h: z.ZodNumber;
    }, z.core.$strict>;
    readonly markSizes: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"markSizes">;
        sizes: z.ZodArray<z.ZodNumber>;
    }, z.core.$strict>;
    readonly matrix: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"matrix">;
        cells: z.ZodArray<z.ZodArray<z.ZodNumber>>;
        caption: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    readonly logoPlates: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"logoPlates">;
        items: z.ZodArray<z.ZodObject<{
            asset: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>>;
            mark: z.ZodOptional<z.ZodLiteral<true>>;
            name: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly material: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        type: z.ZodLiteral<"material">;
        materialId: z.ZodString;
        preset: z.ZodOptional<z.ZodString>;
        uniforms: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>>>;
        anchor: z.ZodOptional<z.ZodNumber>;
        twoTone: z.ZodOptional<z.ZodBoolean>;
        plate: z.ZodOptional<z.ZodEnum<{
            "lower-left": "lower-left";
            "lower-right": "lower-right";
            "upper-left": "upper-left";
        }>>;
        asset: z.ZodOptional<z.ZodString>;
        motion: z.ZodOptional<z.ZodObject<{
            play: z.ZodEnum<{
                off: "off";
                show: "show";
            }>;
            speed: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        controls: z.ZodOptional<z.ZodObject<{
            strength: z.ZodOptional<z.ZodNumber>;
            detail: z.ZodOptional<z.ZodNumber>;
            frequency: z.ZodOptional<z.ZodNumber>;
            amplitude: z.ZodOptional<z.ZodNumber>;
            density: z.ZodOptional<z.ZodNumber>;
            brightness: z.ZodOptional<z.ZodNumber>;
            grain: z.ZodOptional<z.ZodNumber>;
            rotation: z.ZodOptional<z.ZodNumber>;
            centerX: z.ZodOptional<z.ZodNumber>;
            centerY: z.ZodOptional<z.ZodNumber>;
            speed: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        palette: z.ZodOptional<z.ZodEnum<{
            custom: "custom";
            kit: "kit";
        }>>;
        height: z.ZodOptional<z.ZodNumber>;
        caption: z.ZodOptional<z.ZodString>;
        captionSize: z.ZodOptional<z.ZodLiteral<15 | 16>>;
        alt: z.ZodString;
    }, z.core.$strict>;
    readonly box: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"box">;
        fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
        stroke: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
        strokeWidth: z.ZodOptional<z.ZodLiteral<0 | 1 | 1.5 | 2>>;
        radius: z.ZodOptional<z.ZodNumber>;
        padding: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodObject<{
            top: z.ZodNumber;
            right: z.ZodNumber;
            bottom: z.ZodNumber;
            left: z.ZodNumber;
        }, z.core.$strict>]>>;
        height: z.ZodOptional<z.ZodNumber>;
        text: z.ZodOptional<z.ZodString>;
        typography: z.ZodOptional<z.ZodObject<{
            size: z.ZodOptional<z.ZodNumber>;
            weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
            align: z.ZodOptional<z.ZodEnum<{
                center: "center";
                justify: "justify";
                left: "left";
                right: "right";
            }>>;
            tracking: z.ZodOptional<z.ZodNumber>;
            leading: z.ZodOptional<z.ZodNumber>;
            spaceBefore: z.ZodOptional<z.ZodNumber>;
            spaceAfter: z.ZodOptional<z.ZodNumber>;
            columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
            indent: z.ZodOptional<z.ZodNumber>;
            family: z.ZodOptional<z.ZodEnum<{
                "bebas-neue": "bebas-neue";
                "bricolage-grotesque": "bricolage-grotesque";
                "dm-sans": "dm-sans";
                "eb-garamond": "eb-garamond";
                "fira-code": "fira-code";
                fraunces: "fraunces";
                geist: "geist";
                "geist-mono": "geist-mono";
                "ibm-plex-mono": "ibm-plex-mono";
                "ibm-plex-sans": "ibm-plex-sans";
                "instrument-sans": "instrument-sans";
                inter: "inter";
                "jetbrains-mono": "jetbrains-mono";
                lato: "lato";
                "libre-baskerville": "libre-baskerville";
                lora: "lora";
                manrope: "manrope";
                merriweather: "merriweather";
                montserrat: "montserrat";
                newsreader: "newsreader";
                nunito: "nunito";
                "open-sans": "open-sans";
                oswald: "oswald";
                "playfair-display": "playfair-display";
                poppins: "poppins";
                "pt-serif": "pt-serif";
                raleway: "raleway";
                roboto: "roboto";
                "roboto-mono": "roboto-mono";
                "schibsted-grotesk": "schibsted-grotesk";
                "source-sans-3": "source-sans-3";
                "source-serif-4": "source-serif-4";
                "space-grotesk": "space-grotesk";
                "work-sans": "work-sans";
            }>>;
            numerals: z.ZodOptional<z.ZodEnum<{
                tabular: "tabular";
            }>>;
        }, z.core.$strict>>;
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
        dash: z.ZodOptional<z.ZodEnum<{
            dash: "dash";
            dashDot: "dashDot";
            dot: "dot";
            longDash: "longDash";
            longDashDot: "longDashDot";
            solid: "solid";
        }>>;
        valign: z.ZodOptional<z.ZodEnum<{
            bottom: "bottom";
            middle: "middle";
            top: "top";
        }>>;
        shadow: z.ZodOptional<z.ZodObject<{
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
            opacity: z.ZodOptional<z.ZodNumber>;
            angle: z.ZodOptional<z.ZodNumber>;
            distance: z.ZodOptional<z.ZodNumber>;
            blur: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        autofit: z.ZodOptional<z.ZodEnum<{
            grow: "grow";
            none: "none";
            shrink: "shrink";
        }>>;
    }, z.core.$strict>;
    readonly shape: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"shape">;
        shape: z.ZodEnum<{
            [x: string]: string;
        }>;
        fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
        stroke: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
        width: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2 | 3 | 4>>;
        radius: z.ZodOptional<z.ZodNumber>;
        arrowheads: z.ZodOptional<z.ZodEnum<{
            both: "both";
            end: "end";
            none: "none";
            start: "start";
        }>>;
        orientation: z.ZodOptional<z.ZodEnum<{
            "diagonal-down": "diagonal-down";
            "diagonal-up": "diagonal-up";
            horizontal: "horizontal";
            vertical: "vertical";
        }>>;
        height: z.ZodOptional<z.ZodNumber>;
        text: z.ZodOptional<z.ZodString>;
        typography: z.ZodOptional<z.ZodObject<{
            size: z.ZodOptional<z.ZodNumber>;
            weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
            align: z.ZodOptional<z.ZodEnum<{
                center: "center";
                justify: "justify";
                left: "left";
                right: "right";
            }>>;
            tracking: z.ZodOptional<z.ZodNumber>;
            leading: z.ZodOptional<z.ZodNumber>;
            spaceBefore: z.ZodOptional<z.ZodNumber>;
            spaceAfter: z.ZodOptional<z.ZodNumber>;
            columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
            indent: z.ZodOptional<z.ZodNumber>;
            family: z.ZodOptional<z.ZodEnum<{
                "bebas-neue": "bebas-neue";
                "bricolage-grotesque": "bricolage-grotesque";
                "dm-sans": "dm-sans";
                "eb-garamond": "eb-garamond";
                "fira-code": "fira-code";
                fraunces: "fraunces";
                geist: "geist";
                "geist-mono": "geist-mono";
                "ibm-plex-mono": "ibm-plex-mono";
                "ibm-plex-sans": "ibm-plex-sans";
                "instrument-sans": "instrument-sans";
                inter: "inter";
                "jetbrains-mono": "jetbrains-mono";
                lato: "lato";
                "libre-baskerville": "libre-baskerville";
                lora: "lora";
                manrope: "manrope";
                merriweather: "merriweather";
                montserrat: "montserrat";
                newsreader: "newsreader";
                nunito: "nunito";
                "open-sans": "open-sans";
                oswald: "oswald";
                "playfair-display": "playfair-display";
                poppins: "poppins";
                "pt-serif": "pt-serif";
                raleway: "raleway";
                roboto: "roboto";
                "roboto-mono": "roboto-mono";
                "schibsted-grotesk": "schibsted-grotesk";
                "source-sans-3": "source-sans-3";
                "source-serif-4": "source-serif-4";
                "space-grotesk": "space-grotesk";
                "work-sans": "work-sans";
            }>>;
            numerals: z.ZodOptional<z.ZodEnum<{
                tabular: "tabular";
            }>>;
        }, z.core.$strict>>;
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
        padding: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodObject<{
            top: z.ZodNumber;
            right: z.ZodNumber;
            bottom: z.ZodNumber;
            left: z.ZodNumber;
        }, z.core.$strict>]>>;
        valign: z.ZodOptional<z.ZodEnum<{
            bottom: "bottom";
            middle: "middle";
            top: "top";
        }>>;
        autofit: z.ZodOptional<z.ZodEnum<{
            grow: "grow";
            none: "none";
            shrink: "shrink";
        }>>;
        adjust: z.ZodOptional<z.ZodArray<z.ZodNumber>>;
        dash: z.ZodOptional<z.ZodEnum<{
            dash: "dash";
            dashDot: "dashDot";
            dot: "dot";
            longDash: "longDash";
            longDashDot: "longDashDot";
            solid: "solid";
        }>>;
        shadow: z.ZodOptional<z.ZodObject<{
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
            opacity: z.ZodOptional<z.ZodNumber>;
            angle: z.ZodOptional<z.ZodNumber>;
            distance: z.ZodOptional<z.ZodNumber>;
            blur: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        bend: z.ZodOptional<z.ZodNumber>;
        axis: z.ZodOptional<z.ZodEnum<{
            horizontal: "horizontal";
            "horizontal-vertical": "horizontal-vertical";
            vertical: "vertical";
            "vertical-horizontal": "vertical-horizontal";
        }>>;
        points: z.ZodOptional<z.ZodArray<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>>;
        closed: z.ZodOptional<z.ZodLiteral<true>>;
        lineStart: z.ZodOptional<z.ZodEnum<{
            fillArrow: "fillArrow";
            fillCircle: "fillCircle";
            fillDiamond: "fillDiamond";
            fillSquare: "fillSquare";
            none: "none";
            openArrow: "openArrow";
            openCircle: "openCircle";
            openDiamond: "openDiamond";
            openSquare: "openSquare";
            stealth: "stealth";
        }>>;
        lineEnd: z.ZodOptional<z.ZodEnum<{
            fillArrow: "fillArrow";
            fillCircle: "fillCircle";
            fillDiamond: "fillDiamond";
            fillSquare: "fillSquare";
            none: "none";
            openArrow: "openArrow";
            openCircle: "openCircle";
            openDiamond: "openDiamond";
            openSquare: "openSquare";
            stealth: "stealth";
        }>>;
        connect: z.ZodOptional<z.ZodObject<{
            start: z.ZodOptional<z.ZodObject<{
                block: z.ZodString;
                site: z.ZodNumber;
            }, z.core.$strict>>;
            end: z.ZodOptional<z.ZodObject<{
                block: z.ZodString;
                site: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly rule: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"rule">;
        orientation: z.ZodEnum<{
            horizontal: "horizontal";
            vertical: "vertical";
        }>;
        length: z.ZodOptional<z.ZodNumber>;
        weight: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2>>;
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
        dash: z.ZodOptional<z.ZodEnum<{
            dash: "dash";
            dashDot: "dashDot";
            dot: "dot";
            longDash: "longDash";
            longDashDot: "longDashDot";
            solid: "solid";
        }>>;
    }, z.core.$strict>;
    readonly text: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"text">;
        text: z.ZodString;
        typography: z.ZodOptional<z.ZodObject<{
            size: z.ZodOptional<z.ZodNumber>;
            weight: z.ZodOptional<z.ZodLiteral<300 | 400 | 500 | 600 | 700>>;
            align: z.ZodOptional<z.ZodEnum<{
                center: "center";
                justify: "justify";
                left: "left";
                right: "right";
            }>>;
            tracking: z.ZodOptional<z.ZodNumber>;
            leading: z.ZodOptional<z.ZodNumber>;
            spaceBefore: z.ZodOptional<z.ZodNumber>;
            spaceAfter: z.ZodOptional<z.ZodNumber>;
            columns: z.ZodOptional<z.ZodLiteral<1 | 2 | 3>>;
            indent: z.ZodOptional<z.ZodNumber>;
            family: z.ZodOptional<z.ZodEnum<{
                "bebas-neue": "bebas-neue";
                "bricolage-grotesque": "bricolage-grotesque";
                "dm-sans": "dm-sans";
                "eb-garamond": "eb-garamond";
                "fira-code": "fira-code";
                fraunces: "fraunces";
                geist: "geist";
                "geist-mono": "geist-mono";
                "ibm-plex-mono": "ibm-plex-mono";
                "ibm-plex-sans": "ibm-plex-sans";
                "instrument-sans": "instrument-sans";
                inter: "inter";
                "jetbrains-mono": "jetbrains-mono";
                lato: "lato";
                "libre-baskerville": "libre-baskerville";
                lora: "lora";
                manrope: "manrope";
                merriweather: "merriweather";
                montserrat: "montserrat";
                newsreader: "newsreader";
                nunito: "nunito";
                "open-sans": "open-sans";
                oswald: "oswald";
                "playfair-display": "playfair-display";
                poppins: "poppins";
                "pt-serif": "pt-serif";
                raleway: "raleway";
                roboto: "roboto";
                "roboto-mono": "roboto-mono";
                "schibsted-grotesk": "schibsted-grotesk";
                "source-sans-3": "source-sans-3";
                "source-serif-4": "source-serif-4";
                "space-grotesk": "space-grotesk";
                "work-sans": "work-sans";
            }>>;
            numerals: z.ZodOptional<z.ZodEnum<{
                tabular: "tabular";
            }>>;
        }, z.core.$strict>>;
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
        outline: z.ZodOptional<z.ZodObject<{
            color: z.ZodNonOptional<z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
            }>, z.ZodTemplateLiteral<`#${string}`>]>>>;
            width: z.ZodLiteral<1 | 1.5 | 2>;
        }, z.core.$strict>>;
        valign: z.ZodOptional<z.ZodEnum<{
            bottom: "bottom";
            middle: "middle";
            top: "top";
        }>>;
        padding: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodObject<{
            top: z.ZodNumber;
            right: z.ZodNumber;
            bottom: z.ZodNumber;
            left: z.ZodNumber;
        }, z.core.$strict>]>>;
        shadow: z.ZodOptional<z.ZodObject<{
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
            opacity: z.ZodOptional<z.ZodNumber>;
            angle: z.ZodOptional<z.ZodNumber>;
            distance: z.ZodOptional<z.ZodNumber>;
            blur: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        autofit: z.ZodOptional<z.ZodEnum<{
            grow: "grow";
            none: "none";
            shrink: "shrink";
        }>>;
    }, z.core.$strict>;
    readonly icon: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"icon">;
        name: z.ZodEnum<{
            "adjustments-horizontal": "adjustments-horizontal";
            "archive-box": "archive-box";
            "arrow-down-tray": "arrow-down-tray";
            "arrow-right": "arrow-right";
            "arrow-top-right-on-square": "arrow-top-right-on-square";
            "arrow-up": "arrow-up";
            "arrows-right-left": "arrows-right-left";
            "arrows-up-down": "arrows-up-down";
            "bars-3": "bars-3";
            "bars-3-bottom-left": "bars-3-bottom-left";
            "bars-3-bottom-right": "bars-3-bottom-right";
            "bars-3-center-left": "bars-3-center-left";
            beaker: "beaker";
            bell: "bell";
            bolt: "bolt";
            "book-open": "book-open";
            briefcase: "briefcase";
            "building-office-2": "building-office-2";
            "chat-bubble-left-right": "chat-bubble-left-right";
            "check-badge": "check-badge";
            "check-circle": "check-circle";
            "clipboard-document-check": "clipboard-document-check";
            clock: "clock";
            "code-bracket": "code-bracket";
            "cog-6-tooth": "cog-6-tooth";
            "command-line": "command-line";
            cube: "cube";
            "cursor-arrow-rays": "cursor-arrow-rays";
            "device-phone-mobile": "device-phone-mobile";
            "document-text": "document-text";
            envelope: "envelope";
            "exclamation-circle": "exclamation-circle";
            eye: "eye";
            "eye-slash": "eye-slash";
            "finger-print": "finger-print";
            folder: "folder";
            "globe-alt": "globe-alt";
            "gt-mark": "gt-mark";
            home: "home";
            identification: "identification";
            inbox: "inbox";
            key: "key";
            language: "language";
            "list-bullet": "list-bullet";
            "lock-closed": "lock-closed";
            "lock-open": "lock-open";
            "magnifying-glass": "magnifying-glass";
            map: "map";
            newspaper: "newspaper";
            "paint-brush": "paint-brush";
            "pause-circle": "pause-circle";
            "pencil-square": "pencil-square";
            photo: "photo";
            play: "play";
            plus: "plus";
            "presentation-chart-bar": "presentation-chart-bar";
            "rectangle-stack": "rectangle-stack";
            "rocket-launch": "rocket-launch";
            scale: "scale";
            server: "server";
            signal: "signal";
            sparkles: "sparkles";
            "squares-2x2": "squares-2x2";
            star: "star";
            swatch: "swatch";
            "table-cells": "table-cells";
            tag: "tag";
            "user-circle": "user-circle";
            "user-group": "user-group";
            "view-columns": "view-columns";
            "wrench-screwdriver": "wrench-screwdriver";
            "x-circle": "x-circle";
        }>;
        size: z.ZodOptional<z.ZodLiteral<16 | 20 | 24 | 32 | 48 | 64 | 96>>;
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
        shadow: z.ZodOptional<z.ZodObject<{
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
            opacity: z.ZodOptional<z.ZodNumber>;
            angle: z.ZodOptional<z.ZodNumber>;
            distance: z.ZodOptional<z.ZodNumber>;
            blur: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly table: z.ZodObject<{
        type: z.ZodLiteral<"table">;
        columns: z.ZodArray<z.ZodObject<{
            width: z.ZodOptional<z.ZodNumber>;
            align: z.ZodOptional<z.ZodEnum<{
                center: "center";
                left: "left";
                right: "right";
            }>>;
            fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
        }, z.core.$strict>>;
        rows: z.ZodArray<z.ZodObject<{
            cells: z.ZodArray<z.ZodString>;
            header: z.ZodOptional<z.ZodLiteral<true>>;
            height: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        valign: z.ZodOptional<z.ZodEnum<{
            bottom: "bottom";
            middle: "middle";
            top: "top";
        }>>;
        border: z.ZodOptional<z.ZodObject<{
            weight: z.ZodLiteral<0 | 1 | 1.5 | 2>;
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
            dash: z.ZodOptional<z.ZodEnum<{
                dash: "dash";
                dashDot: "dashDot";
                dot: "dot";
                longDash: "longDash";
                longDashDot: "longDashDot";
                solid: "solid";
            }>>;
        }, z.core.$strict>>;
        size: z.ZodOptional<z.ZodLiteral<15 | 16 | 17 | 18 | 20>>;
        spans: z.ZodOptional<z.ZodArray<z.ZodObject<{
            row: z.ZodNumber;
            column: z.ZodNumber;
            rows: z.ZodNumber;
            columns: z.ZodNumber;
        }, z.core.$strict>>>;
        cells: z.ZodOptional<z.ZodArray<z.ZodObject<{
            row: z.ZodNumber;
            column: z.ZodNumber;
            fill: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
            border: z.ZodOptional<z.ZodObject<{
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
                weight: z.ZodOptional<z.ZodLiteral<0 | 1 | 1.5 | 2>>;
                dash: z.ZodOptional<z.ZodEnum<{
                    dash: "dash";
                    dashDot: "dashDot";
                    dot: "dot";
                    longDash: "longDash";
                    longDashDot: "longDashDot";
                    solid: "solid";
                }>>;
            }, z.core.$strict>>;
            align: z.ZodOptional<z.ZodEnum<{
                center: "center";
                left: "left";
                right: "right";
            }>>;
        }, z.core.$strict>>>;
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        shadow: z.ZodOptional<z.ZodObject<{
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
            opacity: z.ZodOptional<z.ZodNumber>;
            angle: z.ZodOptional<z.ZodNumber>;
            distance: z.ZodOptional<z.ZodNumber>;
            blur: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly chart: z.ZodObject<{
        type: z.ZodLiteral<"chart">;
        kind: z.ZodEnum<{
            bar: "bar";
            column: "column";
            line: "line";
            pie: "pie";
        }>;
        categories: z.ZodArray<z.ZodString>;
        series: z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            values: z.ZodArray<z.ZodNumber>;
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
        }, z.core.$strict>>;
        title: z.ZodOptional<z.ZodString>;
        legend: z.ZodOptional<z.ZodEnum<{
            bottom: "bottom";
            left: "left";
            none: "none";
            right: "right";
            top: "top";
        }>>;
        numberFormat: z.ZodOptional<z.ZodEnum<{
            currency: "currency";
            percent: "percent";
            plain: "plain";
            thousands: "thousands";
        }>>;
        labels: z.ZodOptional<z.ZodLiteral<true>>;
        height: z.ZodOptional<z.ZodNumber>;
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        shadow: z.ZodOptional<z.ZodObject<{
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
            opacity: z.ZodOptional<z.ZodNumber>;
            angle: z.ZodOptional<z.ZodNumber>;
            distance: z.ZodOptional<z.ZodNumber>;
            blur: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    readonly picture: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        trim: z.ZodOptional<z.ZodObject<{
            left: z.ZodNumber;
            right: z.ZodNumber;
            top: z.ZodNumber;
            bottom: z.ZodNumber;
        }, z.core.$strict>>;
        mask: z.ZodOptional<z.ZodString>;
        adjust: z.ZodOptional<z.ZodObject<{
            transparency: z.ZodOptional<z.ZodNumber>;
            brightness: z.ZodOptional<z.ZodNumber>;
            contrast: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        frame: z.ZodOptional<z.ZodObject<{
            weight: z.ZodOptional<z.ZodLiteral<1 | 1.5 | 2 | 3 | 4 | 8 | 12>>;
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
            dash: z.ZodOptional<z.ZodEnum<{
                dash: "dash";
                dashDot: "dashDot";
                dot: "dot";
                longDash: "longDash";
                longDashDot: "longDashDot";
                solid: "solid";
            }>>;
        }, z.core.$strict>>;
        shadow: z.ZodOptional<z.ZodObject<{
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
            opacity: z.ZodOptional<z.ZodNumber>;
            angle: z.ZodOptional<z.ZodNumber>;
            distance: z.ZodOptional<z.ZodNumber>;
            blur: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        dither: z.ZodOptional<z.ZodObject<{
            pattern: z.ZodEnum<{
                bayer4: "bayer4";
                bayer8: "bayer8";
                blue64: "blue64";
                halftone: "halftone";
                random: "random";
            }>;
            tone: z.ZodOptional<z.ZodEnum<{
                original: "original";
                three: "three";
                two: "two";
            }>>;
            steps: z.ZodOptional<z.ZodNumber>;
            cell: z.ZodOptional<z.ZodLiteral<1 | 2 | 3 | 4>>;
            strength: z.ZodOptional<z.ZodNumber>;
            black: z.ZodOptional<z.ZodNumber>;
            white: z.ZodOptional<z.ZodNumber>;
            gamma: z.ZodOptional<z.ZodNumber>;
            invert: z.ZodOptional<z.ZodBoolean>;
            polarity: z.ZodOptional<z.ZodEnum<{
                auto: "auto";
                "dark-ground": "dark-ground";
                "light-ground": "light-ground";
                same: "same";
            }>>;
            blur: z.ZodOptional<z.ZodNumber>;
            minFilter: z.ZodOptional<z.ZodNumber>;
            channel: z.ZodOptional<z.ZodEnum<{
                b: "b";
                g: "g";
                gray: "gray";
                r: "r";
            }>>;
            seed: z.ZodOptional<z.ZodNumber>;
        }, z.core.$strict>>;
        type: z.ZodLiteral<"picture">;
        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
        position: z.ZodOptional<z.ZodEnum<{
            bottom: "bottom";
            center: "center";
            top: "top";
        }>>;
        side: z.ZodOptional<z.ZodEnum<{
            "lower-left": "lower-left";
            "lower-right": "lower-right";
            "upper-left": "upper-left";
        }>>;
    }, z.core.$strict>;
    readonly html: z.ZodObject<{
        id: z.ZodString;
        ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
        pos: z.ZodOptional<z.ZodObject<{
            x: z.ZodNumber;
            y: z.ZodNumber;
            w: z.ZodNumber;
            h: z.ZodNumber;
            z: z.ZodOptional<z.ZodNumber>;
            rotate: z.ZodOptional<z.ZodNumber>;
            flip: z.ZodOptional<z.ZodEnum<{
                h: "h";
                hv: "hv";
                v: "v";
            }>>;
            group: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        link: z.ZodOptional<z.ZodUnion<readonly [z.ZodString, z.ZodObject<{
            slide: z.ZodUnion<readonly [z.ZodString, z.ZodEnum<{
                first: "first";
                last: "last";
                next: "next";
                previous: "previous";
            }>]>;
        }, z.core.$strict>]>>;
        alt: z.ZodOptional<z.ZodString>;
        type: z.ZodLiteral<"html">;
        css: z.ZodString;
        html: z.ZodString;
        note: z.ZodString;
        htmlSanitized: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>;
};
