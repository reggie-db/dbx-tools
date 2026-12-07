import { z } from 'zod';
import type { Color } from '../color.ts';
import type { BlockId } from '../ids.ts';
import type { Text } from '../text.ts';
export declare const CHART_KINDS: readonly ['bar', 'column', 'line', 'pie'];
export type ChartKind = (typeof CHART_KINDS)[number];
/** Google's labels for the chart kinds (SPEC-2 4.1, insert.chart). */
export declare const CHART_KIND_LABELS: Readonly<Record<ChartKind, string>>;
export declare const CHART_LEGENDS: readonly ['none', 'right', 'bottom', 'top', 'left'];
export type ChartLegend = (typeof CHART_LEGENDS)[number];
export declare const CHART_NUMBER_FORMATS: readonly ['plain', 'thousands', 'percent', 'currency'];
export type ChartNumberFormat = (typeof CHART_NUMBER_FORMATS)[number];
export declare const CHART_MAX_CATEGORIES = 12;
export declare const CHART_MAX_SERIES = 6;
/** The series colours when none is set, in series order (SPEC-2 2.8.1). */
export declare const CHART_SERIES_COLORS: ReadonlyArray<Color>;
/** chart/size (SPEC-2 0.60): more categories than this in a chart narrower than the width, or more pie slices. */
export declare const CHART_LEGIBLE_CATEGORIES = 8;
export declare const CHART_LEGIBLE_WIDTH_PX = 960;
export type ChartSeries = {
    name: string;
    values: number[];
    color?: Color;
};
/** The chart's own fields; BlockBase (id, ext, pos, link, alt) is added in blocks.ts. */
export type ChartFields = {
    type: 'chart';
    kind: ChartKind;
    categories: string[];
    series: ChartSeries[];
    title?: Text;
    legend?: ChartLegend;
    numberFormat?: ChartNumberFormat;
    /** Show the values on the bars, points or slices. */
    labels?: true;
    /** The chart's height in a flow layout; on a positioned block `pos.h` wins. */
    height?: number;
};
export type ChartBlock = ChartFields & {
    id: BlockId;
    ext?: Record<string, unknown>;
};
export declare const chartSeriesSchema: z.ZodObject<{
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
}, z.core.$strict>;
/** The fields of a chart block as a shape, spread into the block schema in blocks.ts. */
export declare const chartFieldsShape: {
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
};
/**
 * Why a chart's data is refused, or null when it holds (SPEC-2 2.8.1): 1 to 12 categories, 1 to
 * 6 series, every series as long as the categories, a pie with one series. validate.ts reports
 * the first problem as `chart_size` at severity 3 with a pointer.
 */
export declare function chartProblem(chart: Pick<ChartFields, 'kind' | 'categories' | 'series'>): {
    pointer: string;
    message: string;
} | null;
/** Insert > Chart's placeholder data (SPEC-2 2.8.2): three categories, one series of 30, 45, 20. */
export declare function emptyChart(id: BlockId, kind: ChartKind): ChartBlock;
/** The colour of a series: its own, else the palette order. */
export declare function chartSeriesColor(series: ChartSeries, index: number): Color;
/** A value written in the chart's number format (the axis labels, the shown values, the text export). */
export declare function formatChartNumber(value: number, format: ChartNumberFormat | undefined): string;
