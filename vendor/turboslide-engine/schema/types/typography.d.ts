import { z } from 'zod';
import type { FontId } from './fonts.ts';
/** The sheet's type ladder in px (head:59-65 and the block rules; 15 is the floor). */
export declare const TYPE_LADDER: readonly [88, 72, 58, 44, 34, 26, 24, 22, 20, 18, 17, 16, 15];
/**
 * Weights the inspector offers; display weight above 500 is a lint, not a schema error. The PPTX
 * export set holds the 400 and 500 cuts only (export/pptx/fonts-map.ts EXPORT_WEIGHTS): 600 and
 * 700 travel as Medium plus the bold flag, 300 as Regular, and the export report names it.
 */
export declare const TYPE_WEIGHTS: readonly [300, 400, 500, 600, 700];
export type TypeWeight = (typeof TYPE_WEIGHTS)[number];
/** Display weight is capped at 500 (DECK-GRAMMAR.md:20). */
export declare const WEIGHT_CAP = 500;
/** Google's four alignments; justify is SPEC-2 2.2.7. */
export declare const TYPE_ALIGNS: readonly ['left', 'center', 'right', 'justify'];
export type TypeAlign = (typeof TYPE_ALIGNS)[number];
/** Letter spacing steps in em: the display faces at -0.025, rows at -0.01, the credit at 0.01. */
export declare const TYPE_TRACKING: readonly [-0.025, -0.02, -0.015, -0.01, 0, 0.01, 0.02];
/**
 * Line height steps: h1 1.02, big 1.06, title 1.08, h2 1.1, say 1.2, plain 1.4, lead 1.45, p 1.5,
 * panel 1.7, plus Google's Single, 1.15, 1.5 and Double (SPEC-2 2.2.8). type/ladder is a size
 * rule, so a value off this list is not a finding.
 */
export declare const TYPE_LEADING: readonly [1, 1.02, 1.06, 1.08, 1.1, 1.15, 1.2, 1.25, 1.3, 1.4, 1.45, 1.5, 1.7, 2];
/** Google's line spacing menu (SPEC-2 0.20): Single, 1.15, 1.5, Double. */
export declare const LINE_SPACING_PRESETS: readonly [1, 1.15, 1.5, 2];
/**
 * The numeral spacing a block may ask for (docs/archive/rounds/FEATURES.md 3.1 item 4; audit-fonts 2): `tabular`
 * gives every digit the same width so numbers line up in a column; absent keeps the face's
 * proportional digits. One value today; the type is a union so `oldstyle` can join later.
 */
export declare const TYPE_NUMERALS: readonly ['tabular'];
export type TypeNumerals = (typeof TYPE_NUMERALS)[number];
/** The column counts a text container takes (SPEC-2 2.2.10). */
export declare const TYPE_COLUMNS: readonly [1, 2, 3];
export type TypeColumns = (typeof TYPE_COLUMNS)[number];
/** The gap between text columns in px (SPEC-2 2.2.10). */
export declare const COLUMN_GAP_PX = 40;
/** One Increase indent step in px: Google's half inch on this sheet, on the 8 px grid (SPEC-2 0.22). */
export declare const INDENT_STEP_PX = 64;
/** The Add space before or after paragraph step in px (SPEC-2 4.1 format.spacing.addBefore). */
export declare const PARAGRAPH_SPACE_STEP_PX = 8;
export type Typography = {
    /** Font size in px; a value off the ladder is a type/ladder finding. */
    size?: number;
    weight?: TypeWeight;
    align?: TypeAlign;
    /** Letter spacing in em. */
    tracking?: number;
    /** Line height as a factor. */
    leading?: number;
    /** Space before every paragraph but the first, in px (SPEC-2 2.2.9). */
    spaceBefore?: number;
    /** Space after every paragraph but the last, in px (SPEC-2 2.2.9). */
    spaceAfter?: number;
    /** Text columns inside the block (SPEC-2 2.2.10). */
    columns?: TypeColumns;
    /** The paragraphs' left indent in px (SPEC-2 2.2.11). */
    indent?: number;
    /** The face by catalog id (gslides-parity SPEC-5-amendments A5; docs/archive/rounds/PRODUCT.md 4.2); the theme's face when absent. */
    family?: FontId;
    /** Tabular figures (docs/archive/rounds/FEATURES.md 3.1 item 4): every digit the same width; proportional when absent. */
    numerals?: TypeNumerals;
};
export declare const typographyObjectSchema: z.ZodObject<{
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
}, z.core.$strict>;
/** The sentence under the Tabular figures row and in its tooltip (docs/archive/rounds/FEATURES.md 3.1 item 4; judge-seller addition 10). */
export declare const NUMERALS_SENTENCE = "Every digit takes the same width, so numbers line up in a column";
/** The reason the Tabular figures row is disabled on a face without `tnum` (docs/archive/rounds/FEATURES.md 3.1 item 4). */
export declare const NUMERALS_UNAVAILABLE = "This face has no tabular figures";
/** The typography group as one inspector control (control `typography`, SPEC 6.5). */
export declare const typographySchema: z.ZodOptional<z.ZodObject<{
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
export declare function isLadderSize(size: number): boolean;
/** The ladder size nearest a value; ties go to the larger size. */
export declare function nearestLadderSize(size: number): number;
/**
 * The next ladder step below a size, or undefined at the floor: what Shrink text on overflow
 * writes on each pass (gslides-parity SPEC-2 0.23). A size off the ladder steps to the first step
 * under it.
 */
export declare function ladderStepDown(size: number): number | undefined;
/** The inline CSS declarations of a typography record, in a stable order; empty when nothing is set. */
export declare function typographyDeclarations(typography: Typography | undefined): string[];
