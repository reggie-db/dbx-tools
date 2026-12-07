import { z } from 'zod';
import type { Box } from './geometry.ts';
import type { AssetId, BlockId, SlideId } from './ids.ts';
export type { Box } from './geometry.ts';
export { CONTENT_BOX, RAIL_PX, SHEET_HEIGHT, SHEET_WIDTH } from './geometry.ts';
/** The two sheet themes a render, a twin or a finding is stamped with (SPEC 2.1, 4.2). */
export type Theme = 'light' | 'dark';
export declare const THEME_NAMES: readonly ["light", "dark"];
export type RasterKind = 'dia' | 'dither' | 'icon' | 'mark' | 'shot' | 'html' | 'material';
export declare const RASTER_KINDS: readonly ['dia', 'dither', 'icon', 'mark', 'shot', 'html', 'material'];
export type RenderRecord = {
    deckId: string;
    slideId: SlideId;
    revision: number;
    theme: 'light' | 'dark';
    scale: 1 | 2;
    image: string;
    /** 'Chrome for Testing 147.0.7727.15, ANGLE Metal, Apple M5 Max' or the SwiftShader string */
    renderer: string;
    pageErrors: string[];
    consoleErrors: string[];
    overflow: {
        blockId?: BlockId;
        selector: string;
        box: Box;
    }[];
    blocks: Record<BlockId, {
        type: string;
        box: Box;
        lines?: number;
        fontSize?: number;
        fontWeight?: number;
        color?: string;
        /**
         * The height the block's text needs in sheet px, measured from its line boxes plus the
         * padding (gslides-parity SPEC-2 1.6): text/overflow compares it with the box and the fix
         * writes it as pos.h under grow.
         */
        contentHeight?: number;
    }>;
    fonts: {
        status: 'loaded' | 'partial';
        faces: string[];
    };
    anchors: {
        assetId: AssetId;
        recipeKey: string;
        timeMs: number;
    }[];
    rasters: {
        blockId: BlockId;
        kind: RasterKind;
        file: string;
        box: Box;
        alpha: boolean;
    }[];
    timing: {
        readyMs: number;
        screenshotMs: number;
    };
};
export declare const boxSchema: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
export declare const renderRecordSchema: z.ZodObject<{
    deckId: z.ZodString;
    slideId: z.ZodString;
    revision: z.ZodNumber;
    theme: z.ZodEnum<{
        dark: "dark";
        light: "light";
    }>;
    scale: z.ZodLiteral<1 | 2>;
    image: z.ZodString;
    renderer: z.ZodString;
    pageErrors: z.ZodArray<z.ZodString>;
    consoleErrors: z.ZodArray<z.ZodString>;
    overflow: z.ZodArray<z.ZodObject<{
        blockId: z.ZodOptional<z.ZodString>;
        selector: z.ZodString;
        box: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strict>>;
    blocks: z.ZodRecord<z.ZodString, z.ZodObject<{
        type: z.ZodString;
        box: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
        lines: z.ZodOptional<z.ZodNumber>;
        fontSize: z.ZodOptional<z.ZodNumber>;
        fontWeight: z.ZodOptional<z.ZodNumber>;
        color: z.ZodOptional<z.ZodString>;
        contentHeight: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    fonts: z.ZodObject<{
        status: z.ZodEnum<{
            loaded: "loaded";
            partial: "partial";
        }>;
        faces: z.ZodArray<z.ZodString>;
    }, z.core.$strict>;
    anchors: z.ZodArray<z.ZodObject<{
        assetId: z.ZodString;
        recipeKey: z.ZodString;
        timeMs: z.ZodNumber;
    }, z.core.$strict>>;
    rasters: z.ZodArray<z.ZodObject<{
        blockId: z.ZodString;
        kind: z.ZodEnum<{
            dia: "dia";
            dither: "dither";
            html: "html";
            icon: "icon";
            mark: "mark";
            material: "material";
            shot: "shot";
        }>;
        file: z.ZodString;
        box: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
        alpha: z.ZodBoolean;
    }, z.core.$strict>>;
    timing: z.ZodObject<{
        readyMs: z.ZodNumber;
        screenshotMs: z.ZodNumber;
    }, z.core.$strict>;
}, z.core.$strict>;
/** True when a box lies inside the sheet (the sheet/overflow rule, SPEC 7.7). */
export declare function boxInsideSheet(box: Box): boolean;
