import { z } from 'zod';
import type { Inspector } from './annotate.ts';
/** The palette in the order the inspector's swatch row shows it. */
export declare const COLOR_TOKENS: readonly ['ink', 'paper', 'ink-2', 'titanium', 'hair', 'hair-soft', 'plate', 'edge', 'green', 'amber', 'red', 'blue', 'accent'];
export type ColorToken = (typeof COLOR_TOKENS)[number];
/** A custom color: `#rrggbb`, six hex digits after the hash. */
export type HexColor = `#${string}`;
export type Color = ColorToken | HexColor;
/** The four semantic hues, the same in both themes (DECK-GRAMMAR.md:30; head:113-116). */
export declare const SEMANTIC_PALETTE: Readonly<Record<'green' | 'amber' | 'red' | 'blue', HexColor>>;
export declare const HEX_COLOR_PATTERN: RegExp;
export declare const hexColorSchema: z.ZodTemplateLiteral<`#${string}`>;
/** A token name or a `#rrggbb` string; the JSON Schema keeps both branches. */
export declare const colorSchema: z.ZodUnion<readonly [z.ZodEnum<{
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
}>, z.ZodTemplateLiteral<`#${string}`>]>;
/**
 * The one label per token the inspector's palette shows. `blue` reads "Primary", the brand kit's
 * role it paints in every theme (Mint's `#0f6b48`, General Translation's `#2f5ce0`), so the
 * swatch's name matches the colour it draws.
 */
export declare const COLOR_LABELS: Readonly<Record<ColorToken, string>>;
export declare function isColorToken(value: string): value is ColorToken;
export declare function isHexColor(value: string): value is HexColor;
/**
 * The CSS value of a Color: a theme token becomes `var(--token)`, a semantic hue its hex, a
 * custom color its hex as written. The renderer writes this inline; the exporter reads the
 * computed color back from the page, so it never needs a theme here. `blue` is the brand kit's
 * Primary role (docs/archive/rounds/PRODUCT.md 4.1: "links and the key colour of charts and highlights"), so it
 * reads the sheet's `--blue` with its own hex as the fallback; `accent` is the kit's second
 * colour, the sheet's `--accent`.
 */
export declare function colorCss(color: Color): string;
/** A color field annotation with the palette as its snap set (control `color`, SPEC 6.5). */
export declare function colorField(label: string, help: string, group?: Inspector['group']): z.ZodOptional<typeof colorSchema>;
