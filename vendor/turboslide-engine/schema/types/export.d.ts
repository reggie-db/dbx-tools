import { z } from 'zod';
import type { BlockId, SlideId } from './ids.ts';
export type ExportFormat = 'pptx' | 'pdf';
export type ExportMode = 'native' | 'flatten';
/**
 * The PowerPoint font sets (SPEC 8.4; docs/DESIGN.md 4.3, decision C8). `standard` names the
 * families the upstream Inter release installs under (Inter and Inter Medium for text, Inter
 * Display and Inter Display Medium at 44 px and over) and writes the optical size difference as
 * character spacing; `exact` names Inter cut at each text size (Inter Text 14 to Inter Text 26).
 * In both a theme that draws Inter's alternate letters names Inter Display Alternates for its
 * headings.
 */
export type ExportFontSet = 'standard' | 'exact';
/** The font set an export takes when the caller names none. */
export declare const DEFAULT_EXPORT_FONT_SET: ExportFontSet;
/**
 * How a flatten page raster is encoded (docs/pptx.md "The raster policy"): a two-color page as a
 * 1-bit palette PNG, a page whose colors fit 256 entries (or quantize within budget) as an 8-bit
 * palette PNG, a page with a continuous-tone block as a JPEG at quality 92 when it stays within
 * budget, else a truecolor PNG. Every raster is 2x (3200 by 1800).
 */
export declare const PAGE_RASTER_FORMATS: readonly ['png-1bit', 'png-palette', 'png-rgba', 'jpeg'];
export type PageRasterFormat = (typeof PAGE_RASTER_FORMATS)[number];
/**
 * The budgets of the page raster policy as mismatched fractions of the page at pixelmatch
 * threshold 0.1: `perfect` is the claim every page must meet for `ExportReport.perfect`, `palette`
 * is what a quantized palette PNG may lose before the exporter falls back to truecolor, `jpeg` is
 * what a JPEG may lose before the exporter keeps the PNG.
 */
export declare const PAGE_RASTER_BUDGETS: {
    readonly threshold: 0.1;
    readonly perfect: 0.001;
    readonly palette: 0.01;
    readonly jpeg: 0.005;
};
/**
 * Block types the exporter writes as native text in both modes (MILESTONES M2 item 4: the
 * archetypes measured in the pptx report; M5 item 5 added the ruled reference list and the type
 * ladder, whose ink is text and hairlines; the two register quote table stays a raster because
 * its 27 px quote has no cut face and the nearest, GT Inter Text 26 Medium, renders 0.8 percent
 * wider in LibreOffice, docs/export-verification.md). Every other block
 * type is a 2x raster in native mode (icons and marks 3x), and its text is recoverable only
 * through the invisible layer in flatten mode. A composite is a grid whose cells' blocks export as
 * themselves. The lint rule export/non-native and the exporter's report read this one list
 * (SPEC 3.3 item 3 keeps lint and export from importing each other, so the classification lives
 * here). The freeform round added the text box and the three vector primitives (text as a text
 * box, box as a rectangle with a text box, shape as a native rectangle, rounded rectangle,
 * ellipse, line or arrow, rule as a line; docs/freeform.md); the icon block stays a raster like
 * every glyph (SPEC 8.6).
 */
export declare const NATIVE_BLOCK_TYPES: readonly ['heading', 'paragraph', 'credit', 'rows', 'plain', 'refs', 'ladder', 'panel', 'text', 'box', 'shape', 'rule', 'table', 'chart'];
export type NativeBlockType = (typeof NATIVE_BLOCK_TYPES)[number];
/**
 * Block types whose pixels are continuous tone (screenshots, photographs, shader frames). A
 * flatten page that carries one may travel as a JPEG when the JPEG stays within budget
 * (docs/pptx.md); every other page is a PNG.
 */
export declare const CONTINUOUS_TONE_BLOCK_TYPES: readonly ['shot', 'pair', 'tiles', 'details', 'board', 'material'];
/**
 * The export choices a menu offers (MILESTONES M5 item 5: the export dialog with mode, theme, font
 * set and headings raster), as data so the studio's dialog, the CLI help and the skills read one
 * list. Every id is an input field of export.run; every value is one the action accepts.
 */
export type ExportOptionChoice = {
    value: string | number | boolean;
    label: string;
    doc: string;
};
export type ExportOption = {
    id: 'format' | 'mode' | 'theme' | 'fonts' | 'embedFonts' | 'headings' | 'rasterScale' | 'pictureScale' | 'verify';
    label: string;
    /** `one` picks one value, `many` several (theme), `flag` is on or off. */
    kind: 'one' | 'many' | 'flag';
    default: string | number | boolean | string[];
    choices: ExportOptionChoice[];
};
export declare const EXPORT_OPTIONS: readonly ExportOption[];
export declare function isNativeBlockType(type: string): type is NativeBlockType;
export declare function isContinuousToneBlockType(type: string): boolean;
/** The page raster a flatten slide carries, measured against the sheet shot it was encoded from. */
export type PageRasterEntry = {
    format: PageRasterFormat;
    bytes: number;
    /** Distinct colors of the sheet shot, capped at 4097 (above it the page counts as continuous tone). */
    colors: number;
    /** Pixels of the decoded raster that differ from the shot at pixelmatch threshold 0.1. */
    mismatch: number;
    /** `mismatch` over the page's pixels; `perfect` requires every page under 0.001. */
    fraction: number;
};
export type ExportReport = {
    deckId: string;
    revision: number;
    format: ExportFormat;
    mode: ExportMode;
    theme: 'light' | 'dark';
    fontSet: 'exact' | 'standard';
    fontSetVersion: string;
    files: {
        path: string;
        bytes: number;
        sha256: string;
    }[];
    fonts: {
        embedded: string[];
        requiredOnViewer: string[];
        substitutedIn: string[];
    };
    slides: {
        slideId: SlideId;
        /**
         * The theme the entry belongs to. A two-theme run's merged report lists every theme's slides,
         * so a reader attributes an entry (and its `verify.ref`) to a file by this field, not by
         * position; the per-theme reports carry it too and it agrees with their root `theme`.
         */
        theme?: 'light' | 'dark';
        native: BlockId[];
        raster: BlockId[];
        /** Flatten mode: the 2x sheet shot the slide carries as its background, relative to the report. */
        sheet?: string;
        /** Flatten mode: how the sheet shot travels in the file and how far it is from the shot. */
        page?: PageRasterEntry;
        /**
         * The picture's box in sheet px. `regenerated` is true when the export replaced the twin with
         * a two-tone dither regenerated at 2x from the one-bit image (SPEC 8.2 flatten), so the
         * region is verified against the embedded sheet, not against the browser's bilinear upscale.
         */
        pictures?: {
            box: [number, number, number, number];
            regenerated: boolean;
        }[];
        verify?: {
            mismatch: number;
            /** Mismatched fraction outside regenerated picture regions. */
            fraction: number;
            /** The reference scale the diff ran at: 2 for flatten (the raster's own scale), 1 for native. */
            scale?: number;
            /** Regenerated picture regions against the embedded sheet, when the slide has one. */
            pictureMismatch?: number;
            pictureFraction?: number;
            blocks: {
                blockId: BlockId;
                dx: number;
                dy: number;
                dw: number;
                ok: boolean;
            }[];
            ref: string;
            got: string;
            diff: string;
        };
    }[];
    /** the overflow assertion re-run on the exported EMU geometry */
    geometryInBounds: boolean;
    /**
     * True for a flatten export whose every page raster decodes within 0.1 percent of the sheet shot
     * it was encoded from (PAGE_RASTER_BUDGETS.perfect) and whose package validated; never true in
     * native mode, whose text is drawn by the viewer.
     */
    perfect: boolean;
    passed: boolean;
    residual: string[];
};
export declare const pageRasterEntrySchema: z.ZodObject<{
    format: z.ZodEnum<{
        jpeg: "jpeg";
        "png-1bit": "png-1bit";
        "png-palette": "png-palette";
        "png-rgba": "png-rgba";
    }>;
    bytes: z.ZodNumber;
    colors: z.ZodNumber;
    mismatch: z.ZodNumber;
    fraction: z.ZodNumber;
}, z.core.$strict>;
export declare const exportReportSchema: z.ZodObject<{
    deckId: z.ZodString;
    revision: z.ZodNumber;
    format: z.ZodEnum<{
        pdf: "pdf";
        pptx: "pptx";
    }>;
    mode: z.ZodEnum<{
        flatten: "flatten";
        native: "native";
    }>;
    theme: z.ZodEnum<{
        dark: "dark";
        light: "light";
    }>;
    fontSet: z.ZodEnum<{
        exact: "exact";
        standard: "standard";
    }>;
    fontSetVersion: z.ZodString;
    files: z.ZodArray<z.ZodObject<{
        path: z.ZodString;
        bytes: z.ZodNumber;
        sha256: z.ZodString;
    }, z.core.$strict>>;
    fonts: z.ZodObject<{
        embedded: z.ZodArray<z.ZodString>;
        requiredOnViewer: z.ZodArray<z.ZodString>;
        substitutedIn: z.ZodArray<z.ZodString>;
    }, z.core.$strict>;
    slides: z.ZodArray<z.ZodObject<{
        slideId: z.ZodString;
        theme: z.ZodOptional<z.ZodEnum<{
            dark: "dark";
            light: "light";
        }>>;
        native: z.ZodArray<z.ZodString>;
        raster: z.ZodArray<z.ZodString>;
        sheet: z.ZodOptional<z.ZodString>;
        page: z.ZodOptional<z.ZodObject<{
            format: z.ZodEnum<{
                jpeg: "jpeg";
                "png-1bit": "png-1bit";
                "png-palette": "png-palette";
                "png-rgba": "png-rgba";
            }>;
            bytes: z.ZodNumber;
            colors: z.ZodNumber;
            mismatch: z.ZodNumber;
            fraction: z.ZodNumber;
        }, z.core.$strict>>;
        pictures: z.ZodOptional<z.ZodArray<z.ZodObject<{
            box: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
            regenerated: z.ZodBoolean;
        }, z.core.$strict>>>;
        verify: z.ZodOptional<z.ZodObject<{
            mismatch: z.ZodNumber;
            fraction: z.ZodNumber;
            scale: z.ZodOptional<z.ZodNumber>;
            pictureMismatch: z.ZodOptional<z.ZodNumber>;
            pictureFraction: z.ZodOptional<z.ZodNumber>;
            blocks: z.ZodArray<z.ZodObject<{
                blockId: z.ZodString;
                dx: z.ZodNumber;
                dy: z.ZodNumber;
                dw: z.ZodNumber;
                ok: z.ZodBoolean;
            }, z.core.$strict>>;
            ref: z.ZodString;
            got: z.ZodString;
            diff: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    geometryInBounds: z.ZodBoolean;
    perfect: z.ZodBoolean;
    passed: z.ZodBoolean;
    residual: z.ZodArray<z.ZodString>;
}, z.core.$strict>;
/**
 * What `turboslide export check <file.pptx>` reports (export.check): the package walked as a zip
 * against its content types and relationships, the page count and size, the media formats, the
 * embedded fonts, the slide names, python-pptx reopening the file when an interpreter with the
 * module exists, and QuickLook rendering the first page when macOS provides it.
 */
export type ExportCheck = {
    file: string;
    bytes: number;
    parts: number;
    slides: number;
    notes: number;
    pageSize: {
        cx: number;
        cy: number;
    };
    pageSizeOk: boolean;
    /** Slide names from `<p:cSld name>`, in slide order. */
    slideNames: string[];
    /** Slides that carry a title placeholder (hidden or visible). */
    titledSlides: number;
    /** Media parts per format: png-1bit, png-palette, png-rgba, png-gray, jpeg, other. */
    formats: Record<string, number>;
    mediaBytes: number;
    embeddedFonts: string[];
    /**
     * Every embedded font slot with the part its relationship targets and the family and style the
     * part's EOT header declares (docs/pptx.md "The catalog faces in Editable text").
     */
    fontParts?: {
        typeface: string;
        slot: 'regular' | 'bold' | 'italic' | 'boldItalic';
        part: string | null;
        declares: string | null;
        style: string | null;
        bytes: number;
    }[];
    /** The typefaces the runs name that no font part embeds. */
    fontsNotEmbedded?: string[];
    custGeom: number;
    normAutofit: number;
    kernZero: number;
    shapes: number;
    outOfBounds: number;
    /** The parity round two counts (gslides-parity SPEC-2 11.3), written by exports of this round. */
    italicRuns?: number;
    rotated?: number;
    groups?: number;
    charts?: number;
    connectors?: number;
    numCol?: number;
    avLst?: number;
    tables?: number;
    mergedCells?: number;
    relationships: {
        checked: number;
        invalid: string[];
    };
    contentTypes: {
        undeclared: string[];
        missingOverrides: string[];
    };
    pythonPptx: {
        ran: boolean;
        python?: string;
        slides?: number;
        shapes?: number;
        error?: string;
    };
    quickLook: {
        ran: boolean;
        png?: string;
        width?: number;
        height?: number;
        ms?: number;
        error?: string;
    };
    issues: string[];
    valid: boolean;
};
export declare const exportCheckSchema: z.ZodObject<{
    file: z.ZodString;
    bytes: z.ZodNumber;
    parts: z.ZodNumber;
    slides: z.ZodNumber;
    notes: z.ZodNumber;
    pageSize: z.ZodObject<{
        cx: z.ZodNumber;
        cy: z.ZodNumber;
    }, z.core.$strict>;
    pageSizeOk: z.ZodBoolean;
    slideNames: z.ZodArray<z.ZodString>;
    titledSlides: z.ZodNumber;
    formats: z.ZodRecord<z.ZodString, z.ZodNumber>;
    mediaBytes: z.ZodNumber;
    embeddedFonts: z.ZodArray<z.ZodString>;
    fontParts: z.ZodOptional<z.ZodArray<z.ZodObject<{
        typeface: z.ZodString;
        slot: z.ZodEnum<{
            bold: "bold";
            boldItalic: "boldItalic";
            italic: "italic";
            regular: "regular";
        }>;
        part: z.ZodNullable<z.ZodString>;
        declares: z.ZodNullable<z.ZodString>;
        style: z.ZodNullable<z.ZodString>;
        bytes: z.ZodNumber;
    }, z.core.$strict>>>;
    fontsNotEmbedded: z.ZodOptional<z.ZodArray<z.ZodString>>;
    custGeom: z.ZodNumber;
    normAutofit: z.ZodNumber;
    kernZero: z.ZodNumber;
    shapes: z.ZodNumber;
    outOfBounds: z.ZodNumber;
    italicRuns: z.ZodOptional<z.ZodNumber>;
    rotated: z.ZodOptional<z.ZodNumber>;
    groups: z.ZodOptional<z.ZodNumber>;
    charts: z.ZodOptional<z.ZodNumber>;
    connectors: z.ZodOptional<z.ZodNumber>;
    numCol: z.ZodOptional<z.ZodNumber>;
    avLst: z.ZodOptional<z.ZodNumber>;
    tables: z.ZodOptional<z.ZodNumber>;
    mergedCells: z.ZodOptional<z.ZodNumber>;
    relationships: z.ZodObject<{
        checked: z.ZodNumber;
        invalid: z.ZodArray<z.ZodString>;
    }, z.core.$strict>;
    contentTypes: z.ZodObject<{
        undeclared: z.ZodArray<z.ZodString>;
        missingOverrides: z.ZodArray<z.ZodString>;
    }, z.core.$strict>;
    pythonPptx: z.ZodObject<{
        ran: z.ZodBoolean;
        python: z.ZodOptional<z.ZodString>;
        slides: z.ZodOptional<z.ZodNumber>;
        shapes: z.ZodOptional<z.ZodNumber>;
        error: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    quickLook: z.ZodObject<{
        ran: z.ZodBoolean;
        png: z.ZodOptional<z.ZodString>;
        width: z.ZodOptional<z.ZodNumber>;
        height: z.ZodOptional<z.ZodNumber>;
        ms: z.ZodOptional<z.ZodNumber>;
        error: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    issues: z.ZodArray<z.ZodString>;
    valid: z.ZodBoolean;
}, z.core.$strict>;
