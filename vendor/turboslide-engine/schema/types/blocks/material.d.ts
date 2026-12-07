import { z } from 'zod';
import type { AssetId, BlockId } from '../ids.ts';
import type { Position } from '../position.ts';
import type { BlockLink, Text } from '../text.ts';
/** The uniform value forms a recipe records (Asset.source.uniforms, SPEC 4.2). */
export type MaterialUniformValue = number | number[] | string;
export type MaterialUniforms = Record<string, MaterialUniformValue>;
/** deck.ts PLATE_SIDES, repeated by value (this module sits below deck.ts). */
export declare const MATERIAL_PLATE_SIDES: readonly ['lower-left', 'lower-right', 'upper-left'];
export type MaterialPlateSide = (typeof MATERIAL_PLATE_SIDES)[number];
/** Frame anchors the deck's openers were sampled at (OPENERS.md: about 4, 5.5 and 7 seconds). */
export declare const MATERIAL_ANCHORS: readonly [4000, 5500, 7000];
/** The latest moment a still can hold, in ms of the pattern's own clock (the shader design 2.3). */
export declare const MATERIAL_ANCHOR_MAX_MS = 60000;
/**
 * The chosen still's moment, the one schema every action that takes it parses through
 * (`shader.insert`, `shader.set /anchor`, `shader.render`, `material.capture`,
 * `slide.setBackgroundMaterial`): a whole number of ms from 0 to 60,000. The stored block keeps
 * `nonnegative` until the stored decks are scanned for anchors outside the range.
 */
export declare const materialAnchorSchema: z.ZodNumber;
/** The two values of `motion.play` (docs/archive/rounds/FEATURES.md 5.1, 5.6): the show plays the shader, or never. */
export declare const MATERIAL_MOTION_PLAYS: readonly ['off', 'show'];
export type MaterialMotionPlay = (typeof MATERIAL_MOTION_PLAYS)[number];
/** The show's motion of a shader (5.6): `play` and the speed the show plays it at (1 when absent). */
export type MaterialMotion = {
    play: MaterialMotionPlay;
    speed?: number;
};
/**
 * The eleven common controls of the Shader section (docs/archive/rounds/FEATURES.md 5.2, 5.3; Glyphfield's
 * `LiveMaterialSettings` with the three colours taken by the kit's palette and one rotation axis
 * for a flat shader). Every field is optional: an absent control reads as its default and moves
 * nothing, so a preset keeps its authored uniforms until a control moves. The ranges are the
 * published ones of Glyphfield's `agentCatalog.ts` and live in @turboslide/materials/controls.
 */
export type MaterialControls = {
    strength?: number;
    detail?: number;
    frequency?: number;
    amplitude?: number;
    density?: number;
    brightness?: number;
    grain?: number;
    rotation?: number;
    centerX?: number;
    centerY?: number;
    speed?: number;
};
export declare const MATERIAL_CONTROL_NAMES: readonly ["strength", "detail", "frequency", "amplitude", "density", "brightness", "grain", "rotation", "centerX", "centerY", "speed"];
export type MaterialControlName = (typeof MATERIAL_CONTROL_NAMES)[number];
/** Whose colours the recipe draws (5.7): the brand kit's six roles, or a deck that left the kit. */
export declare const MATERIAL_PALETTES: readonly ['kit', 'custom'];
export type MaterialPalette = (typeof MATERIAL_PALETTES)[number];
export type MaterialBlock = {
    id: BlockId;
    ext?: Record<string, unknown>;
    /** The box on a freeform slide (position.ts), as on every block. */
    pos?: Position;
    /** A whole-object link (gslides-parity SPEC 7.2.7), as on every block. */
    link?: BlockLink;
    type: 'material';
    /** The catalog id: `paper:liquid-metal`, `paper:gem-smoke`. */
    materialId: string;
    /** A palette preset of the catalog entry, applied under `uniforms`. */
    preset?: string;
    /** Uniform overrides in the recipe's `u_*` names, the form Asset.source.uniforms records. */
    uniforms?: MaterialUniforms;
    /** The frame time in ms the capture freezes (the time anchor of the frame contract). */
    anchor?: number;
    /** Capture the frame as a two-tone twin pair through the deck's screen (SPEC 5.4). */
    twoTone?: boolean;
    /** The plate rectangle the two-tone metrics are screened against (PLATE_BOXES). */
    plate?: MaterialPlateSide;
    /** The frozen frame asset the block shows; absent until the recipe is captured. */
    asset?: AssetId;
    /**
     * The show's motion of the features round (docs/archive/rounds/FEATURES.md 5.6), superseded by
     * the slide's and the deck's Playback (`slidePlay`, the shader design 3.1): read by nothing and
     * written by nothing, kept so the decks that hold it stay valid.
     */
    motion?: MaterialMotion;
    /** The Shader section's common controls (5.2, 5.3); absent means the preset's authored uniforms. */
    controls?: MaterialControls;
    /** Whose colours the recipe draws (5.7); absent is the kit's. */
    palette?: MaterialPalette;
    /** The figure's height in sheet px; the width is the slot's and the frame keeps 16:9 inside it. */
    height?: number;
    caption?: Text;
    captionSize?: 16 | 15;
    alt: string;
};
export declare const materialUniformValueSchema: z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>;
export declare const materialUniformsSchema: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>>;
export declare const materialMotionSchema: z.ZodObject<{
    play: z.ZodEnum<{
        off: "off";
        show: "show";
    }>;
    speed: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const materialControlsSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const materialBlockSchema: z.ZodObject<{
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
/** The recipe fields of a block, the part `material.capture` reads. */
export type MaterialRecipe = {
    materialId: string;
    preset?: string;
    uniforms?: MaterialUniforms;
    anchor?: number;
    twoTone?: boolean;
    plate?: MaterialPlateSide;
};
export declare function materialRecipeOf(block: MaterialBlock): MaterialRecipe;
export type MaterialUniformKind = 'float' | 'int' | 'color' | 'colors' | 'enum' | 'bool';
/** One uniform of a catalog entry: the schema the inspector and the CLI validate values against. */
export type MaterialUniformSpec = {
    /** The recipe name, `u_scale`. */
    name: string;
    label: string;
    kind: MaterialUniformKind;
    /** The value the material takes when the recipe and the preset name none. */
    default: MaterialUniformValue;
    min?: number;
    max?: number;
    step?: number;
    /** For `enum`: the named values and the numbers the shader reads. */
    options?: {
        name: string;
        value: number;
    }[];
    /** For `colors`: the most entries the shader reads. */
    maxCount?: number;
    help?: string;
};
export type MaterialPreset = {
    name: string;
    label: string;
    doc: string;
    uniforms: MaterialUniforms;
};
/** `paper` (Paper Shaders), `glyph` (Glyphfield's own WebGL2 and Canvas 2D engine), `proto` (stubs). */
export type MaterialFamily = 'paper' | 'glyph' | 'proto';
export type MaterialCatalogEntry = {
    /** `paper:liquid-metal`, `glyph:liquid-glass`, `proto:event-horizon`. */
    id: string;
    family: MaterialFamily;
    /** The engine that draws it: `Paper Shaders`, `Glyphfield WebGL2` or `Glyphfield Canvas 2D`; absent on a stub. */
    engine?: string;
    label: string;
    doc: string;
    /** false for the proto:* engines until open question 9 is answered. */
    available: boolean;
    /** The upstream author and license line the credit names. */
    credit: string;
    license: string;
    uniforms: MaterialUniformSpec[];
    presets: MaterialPreset[];
};
export declare const materialUniformSpecSchema: z.ZodObject<{
    name: z.ZodString;
    label: z.ZodString;
    kind: z.ZodEnum<{
        bool: "bool";
        color: "color";
        colors: "colors";
        enum: "enum";
        float: "float";
        int: "int";
    }>;
    default: z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>;
    min: z.ZodOptional<z.ZodNumber>;
    max: z.ZodOptional<z.ZodNumber>;
    step: z.ZodOptional<z.ZodNumber>;
    options: z.ZodOptional<z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        value: z.ZodNumber;
    }, z.core.$strict>>>;
    maxCount: z.ZodOptional<z.ZodNumber>;
    help: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const materialPresetSchema: z.ZodObject<{
    name: z.ZodString;
    label: z.ZodString;
    doc: z.ZodString;
    uniforms: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>>;
}, z.core.$strict>;
export declare const materialCatalogEntrySchema: z.ZodObject<{
    id: z.ZodString;
    family: z.ZodEnum<{
        glyph: "glyph";
        paper: "paper";
        proto: "proto";
    }>;
    engine: z.ZodOptional<z.ZodString>;
    label: z.ZodString;
    doc: z.ZodString;
    available: z.ZodBoolean;
    credit: z.ZodString;
    license: z.ZodString;
    uniforms: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        label: z.ZodString;
        kind: z.ZodEnum<{
            bool: "bool";
            color: "color";
            colors: "colors";
            enum: "enum";
            float: "float";
            int: "int";
        }>;
        default: z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>;
        min: z.ZodOptional<z.ZodNumber>;
        max: z.ZodOptional<z.ZodNumber>;
        step: z.ZodOptional<z.ZodNumber>;
        options: z.ZodOptional<z.ZodArray<z.ZodObject<{
            name: z.ZodString;
            value: z.ZodNumber;
        }, z.core.$strict>>>;
        maxCount: z.ZodOptional<z.ZodNumber>;
        help: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    presets: z.ZodArray<z.ZodObject<{
        name: z.ZodString;
        label: z.ZodString;
        doc: z.ZodString;
        uniforms: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
