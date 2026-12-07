import { z } from 'zod';
import type { Color } from '../color.ts';
import type { BlockId } from '../ids.ts';
import type { Dash } from '../shapes.ts';
import type { Text } from '../text.ts';
/** Google's table limit (R11 A8): 20 columns by 20 rows. */
export declare const TABLE_MAX_COLUMNS = 20;
export declare const TABLE_MAX_ROWS = 20;
/** The `.rows` size ladder the table draws at; 20 when absent (head:96-101). */
export declare const TABLE_SIZES: readonly [20, 18, 17, 16, 15];
export type TableSize = (typeof TABLE_SIZES)[number];
export declare const TABLE_ALIGNS: readonly ['left', 'center', 'right'];
export type TableAlign = (typeof TABLE_ALIGNS)[number];
export declare const TABLE_VALIGNS: readonly ['top', 'middle', 'bottom'];
export type TableValign = (typeof TABLE_VALIGNS)[number];
/** 0 is Google's Transparent border: no rule is drawn (SPEC-2 0.63). */
export declare const TABLE_BORDER_WEIGHTS: readonly [0, 1, 1.5, 2];
export type TableBorderWeight = (typeof TABLE_BORDER_WEIGHTS)[number];
export type TableColumn = {
    width?: number;
    align?: TableAlign;
    fill?: Color;
};
export type TableRow = {
    cells: Text[];
    header?: true;
    height?: number;
};
/** A merged cell: the anchor at (row, column) spanning `rows` by `columns` cells (SPEC-2 2.7.1). */
export type TableSpan = {
    row: number;
    column: number;
    rows: number;
    columns: number;
};
/** The border of one cell or of the table (SPEC-2 2.7.2, 2.7.3). */
export type CellBorder = {
    color?: Color;
    weight?: TableBorderWeight;
    dash?: Dash;
};
/**
 * One styled cell (SPEC-2 2.7.2): a fill, a border, and since the polish round its own alignment
 * (docs/archive/rounds/POLISH.md 2.2 item 10: Center on a cell range centres those cells and not the column;
 * the renderer reads `align` here before the column's).
 */
export type TableCellStyle = {
    row: number;
    column: number;
    fill?: Color;
    border?: CellBorder;
    align?: TableAlign;
};
export type TableBorder = {
    weight: TableBorderWeight;
    color?: Color;
    dash?: Dash;
};
/** The table's own fields; BlockBase (id, ext, pos, link, alt) is added in blocks.ts. */
export type TableFields = {
    type: 'table';
    columns: TableColumn[];
    /** cells use multilineTextSchema */
    rows: TableRow[];
    valign?: TableValign;
    border?: TableBorder;
    /** the .rows ladder; 20 when absent */
    size?: TableSize;
    spans?: TableSpan[];
    cells?: TableCellStyle[];
};
export type TableBlock = TableFields & {
    id: BlockId;
    ext?: Record<string, unknown>;
};
export declare const tableColumnSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const tableRowSchema: z.ZodObject<{
    cells: z.ZodArray<z.ZodString>;
    header: z.ZodOptional<z.ZodLiteral<true>>;
    height: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const tableSpanSchema: z.ZodObject<{
    row: z.ZodNumber;
    column: z.ZodNumber;
    rows: z.ZodNumber;
    columns: z.ZodNumber;
}, z.core.$strict>;
export declare const cellBorderSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const tableCellStyleSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const tableBorderSchema: z.ZodObject<{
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
}, z.core.$strict>;
/** The fields of a table block as a shape, spread into the block schema in blocks.ts. */
export declare const tableFieldsShape: {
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
};
/** The cells a span covers as `r,c` keys, the anchor included. */
export declare function spanCells(span: TableSpan): string[];
/** The span whose extent covers a cell, or undefined. */
export declare function spanAt(spans: ReadonlyArray<TableSpan> | undefined, row: number, column: number): TableSpan | undefined;
/** True when the cell is covered by a span whose anchor is another cell (the renderer skips it). */
export declare function isCoveredCell(spans: ReadonlyArray<TableSpan> | undefined, row: number, column: number): boolean;
/**
 * Why a table's shape is refused, or null when it holds: at most 20 by 20, every row with
 * exactly as many cells as there are columns (gslides-parity SPEC 7.3), every span inside the grid
 * with none overlapping and none of one cell, every styled cell inside the grid (SPEC-2 2.7).
 * validate.ts reports the first problem as `table_size` at severity 3 with a pointer.
 */
export declare function tableSizeProblem(table: Pick<TableFields, 'columns' | 'rows'> & Partial<Pick<TableFields, 'spans' | 'cells'>>): {
    pointer: string;
    message: string;
} | null;
/** The narrowest a column drag or a column insert leaves a column, in sheet px (docs/archive/rounds/RETURN.md 2.4 fix 5). */
export declare const TABLE_MIN_COLUMN_PX = 40;
/** The line height of a table cell, as the theme draws it (sheet.css `.ts-sheet .table`). */
export declare const TABLE_LINE_HEIGHT = 1.45;
/** The padding above and below a cell's text, in sheet px (sheet.css `.ts-sheet .table .td`). */
export declare const TABLE_CELL_PADDING_PX = 12;
/** The rule weight under every row: the block's border weight, 1 when unset, 0 for Transparent. */
export declare function tableRuleWeight(block: Pick<TableFields, 'border'>): number;
/**
 * The height of one empty row at a ladder size in sheet px, its rule included: the line box
 * (the size times the line height), the two paddings and the rule under the row. 54 at 20 px
 * with the hairline (12 + 29 + 12 + 1); the fraction the smaller sizes give stays (26.1 at 18),
 * since the browser draws it and the sum of a column of such rows is what the box holds.
 */
export declare function tableRowHeight(size: number, rule?: number): number;
/**
 * The floor of one row's track in sheet px: its set `height` (Google's minimum row height, the
 * row grows past it with its text), else the empty row's height at the table's size.
 */
export declare function tableRowTrack(block: Pick<TableFields, 'size' | 'border'>, row: Pick<TableRow, 'height'>): number;
/**
 * The height the table's box needs with no wrapped text, in sheet px: the hairline above plus
 * every row's track floor. 163 for three empty rows at 20 px, 271 for five. The insert sizes its
 * box from it, a resize stops at it, and the rows' drawn height never reads below it.
 */
export declare function tableRowsFloor(block: Pick<TableFields, 'rows' | 'size' | 'border'>): number;
/**
 * The box height Insert > Table gives a table of `rows` empty rows at the ladder `size` (the
 * width stays the tool's 960): `tableRowsFloor` of the empty table, whole px. The insert never
 * shrinks it (docs/archive/rounds/POLISH.md 2.2 item 6): a table taller than the free room lands at the room's
 * top at this height and runs past the room, as Google's does.
 */
export declare function tableBoxHeight(rows: number, size?: number): number;
/**
 * How many empty rows a `room` of sheet px holds at the ladder `size`, the hairline above
 * included: 13 in the 642 px content box at 15 px (46.75 a row), 11 at 20 px. At least 1, at most
 * the cap. The grid picker's size words name this count past it (docs/archive/rounds/POLISH.md 2.2 item 6), so
 * a seller picking twenty rows knows the table will run off the slide.
 */
export declare function tableRowsThatFit(room: number, size?: number): number;
/**
 * The `pos.h` a commit writes so the ring meets the last rule (the table's autofit, the rule
 * text blocks have as `grow`): `rowsHeight` is the drawn height of the rows with the hairline
 * above, read from the stage; the new height when it exceeds the box by more than a pixel, else
 * null (a box taller than its rows keeps its slack, which the rows share).
 */
export declare function tableGrownHeight(block: Pick<TableFields, 'rows'> & {
    pos?: {
        h: number;
    };
}, rowsHeight: number | null): number | null;
/**
 * The `pos.h` a rows edit leaves the box at so the rows it added draw inside the ring
 * (VERIFICATION.md "Objects round, pass 1" finding 1; docs/archive/rounds/OBJECTS.md 3.3 item 3 with the fix
 * round's proposal in build/b2.md): the box grows by the track of every row the edit added (its
 * set height, else the empty row's pitch at the table's size, 54 at 20 px), the rule the edge
 * "+" applies with the last row's drawn height (packages/chrome table-tools.ts `edgeInsert`) and
 * Google's (a row inserted grows the table by its height), so the rows below keep their drawn
 * heights and a box with slack keeps it. A removed row leaves the box, which the rows share.
 * Null when no row was added or the table has no box; whole px otherwise. The reducer level
 * rule, since the menu's command reaches the store with no stage to measure on.
 */
export declare function tableGrownByRows(block: Pick<TableFields, 'rows' | 'size' | 'border'> & {
    pos?: {
        h: number;
    };
}, rows: ReadonlyArray<TableRow>): number | null;
/** What a row seam drag reads from the stage: every row's drawn pitch and its natural height, in sheet px. */
export type TableRowsMeasure = {
    /** the hairline above the first row */
    top: number;
    /** per row: the pitch drawn (this row's top to the next one's) and the least it can draw at (its text with the paddings and the rule) */
    rows: {
        drawn: number;
        natural: number;
    }[];
};
/**
 * The rows after the seam under row `index` moved by `dy` px (docs/archive/rounds/OBJECTS.md 3.3 item 4;
 * Google drags a gridline between rows): every row takes its drawn height as its `height`, so
 * the slack the box held is captured and nothing else moves, row `index` takes its drawn height
 * plus the drag, never below its natural height (the text with the paddings and the rule), and
 * the table's box is the rows' new sum with the hairline above, so the rows below move down and
 * the seam under the last row grows the table. Null when nothing changes (a click, a seam at its
 * floor, an index off the grid, a measure that does not match the rows).
 */
export declare function rowsAfterSeamDrag(block: Pick<TableFields, 'rows'>, measure: TableRowsMeasure, index: number, dy: number): {
    rows: TableRow[];
    height: number;
    boxHeight: number;
} | null;
/**
 * The widths the columns draw at inside a table `total` px wide, the grid template's own rule
 * (packages/render blocks/table.ts tableColumnsTemplate): equal shares when no column carries a
 * width; the widths scaled to the total when every column carries one (the template is
 * proportional, so a resized table scales its columns and a sum that drifted from the box still
 * fills it); a width kept in px where set and the remainder shared by the others otherwise.
 * Never negative; a total of 0 gives zeros. The seam handle and the column commands read it.
 */
export declare function columnShares(columns: ReadonlyArray<TableColumn>, total: number): number[];
/**
 * The columns after a seam between `index` and `index + 1` moved by `dx` px inside a table
 * `total` px wide (docs/archive/rounds/RETURN.md 2.4 fix 5; Google drags a gridline, research 05 A6): the left
 * column widens by dx and its neighbour narrows, neither below TABLE_MIN_COLUMN_PX, the others
 * keep their drawn widths, and every column carries a width so the grid stays proportional.
 * Null when nothing would change (a click, a seam at its limit, an index off the grid).
 */
export declare function columnsAfterSeamDrag(columns: ReadonlyArray<TableColumn>, total: number, index: number, dx: number): {
    columns: TableColumn[];
    left: number;
    right: number;
} | null;
/** An empty table of the given size with a header row: what the grid picker inserts (SPEC 7.3). */
export declare function emptyTable(id: BlockId, columns: number, rows: number, options?: {
    header?: boolean;
}): TableBlock;
/**
 * The row and column commands of Google's table menus as new field values (gslides-parity
 * SPEC 7.3, SPEC-2 2.7): each one is written back with one `block.set` per changed field. The
 * round one single-cell forms stay; the counted and ranged forms are the round two additions.
 * Indexes are zero based; an index past the end appends.
 */
export type TableCommand = {
    kind: 'insertRowAbove';
    row: number;
} | {
    kind: 'insertRowBelow';
    row: number;
} | {
    kind: 'insertColumnLeft';
    column: number;
} | {
    kind: 'insertColumnRight';
    column: number;
} | {
    kind: 'deleteRow';
    row: number;
} | {
    kind: 'deleteColumn';
    column: number;
} | {
    kind: 'deleteTable';
} | {
    kind: 'distributeRows';
    total?: number;
} | {
    kind: 'distributeColumns';
    total?: number;
} | {
    kind: 'insertRows';
    at: number;
    count?: number;
    where: 'above' | 'below';
} | {
    kind: 'insertColumns';
    at: number;
    count?: number;
    where: 'left' | 'right';
} | {
    kind: 'deleteRows';
    from: number;
    to?: number;
} | {
    kind: 'deleteColumns';
    from: number;
    to?: number;
} | {
    kind: 'merge';
    from: [number, number];
    to: [number, number];
} | {
    kind: 'unmerge';
    at: [number, number];
} | {
    kind: 'cellStyle';
    cells: [number, number][];
    fill?: Color | null;
    border?: CellBorder | null;
};
/** The table fields a command rewrites; `spans` and `cells` absent mean the field is removed. */
export type TableEdit = {
    columns: TableColumn[];
    rows: TableRow[];
    spans?: TableSpan[];
    cells?: TableCellStyle[];
} | {
    deleted: true;
};
/** Applies one command and returns the new fields, or `deleted` for Delete table. */
export declare function applyTableCommand(table: Pick<TableFields, 'columns' | 'rows'> & Partial<Pick<TableFields, 'spans' | 'cells'>>, command: TableCommand): TableEdit;
