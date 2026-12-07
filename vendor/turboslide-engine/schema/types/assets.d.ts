import { z } from 'zod';
import type { AssetId } from './ids.ts';
export declare const ASSET_ROLES: readonly ['opener', 'mood', 'capture', 'detail', 'thumb', 'render', 'icon', 'logo', 'frame', 'other'];
export type AssetRole = (typeof ASSET_ROLES)[number];
/** The build rule, from build-deck.mjs:72-76. */
export declare const INLINE_RULES: readonly ['native', 'resample-1280', 'two-color', 'pass-through'];
export type InlineRule = (typeof INLINE_RULES)[number];
export type AssetTwins = {
    light: string;
    dark: string;
} | {
    neutral: string;
};
export type AssetSource = {
    kind: 'material';
    materialId: string;
    uniforms: Record<string, number | number[] | string>;
    /**
     * The frame's pixels: 3200 by 1800 for the 16:9 box, and since the features round's ship two
     * the box's own aspect with the long side 3200 (docs/archive/rounds/FEATURES.md 5.5: 3200 by 800 for a 4:1
     * band, 1800 by 3200 for a 9:16 box).
     */
    size: [number, number];
    timeMs: number;
    /**
     * Where the frame was rendered: the hosted job's Metal or SwiftShader, or `client`, the
     * editor's own WebGL (docs/archive/rounds/FEATURES.md 5.5); `renderer` names the GPU string either way.
     */
    backend: 'angle-metal' | 'swiftshader' | 'client';
    renderer: string;
    /** The capture's own identity: sha256 over materialId, uniforms, size, timeMs and backend. */
    recipeKey: string;
    /**
     * What decides staleness (docs/archive/rounds/FEATURES.md 5.5): sha256 over the material, the preset, the
     * resolved uniforms, the anchor, the six kit colours and the box's aspect, without the pixel
     * size and the backend, so a client frame and a hosted frame of one recipe share it. Absent
     * on a frame captured before the features round, which is stale by that absence.
     */
    frameKey?: string;
} | {
    kind: 'capture';
    url: string;
    viewport: [1440, 900];
    scale: 2;
    theme: 'light' | 'dark' | 'both';
    region?: [number, number, number, number];
    recipe: string;
} | {
    kind: 'photo';
    origin: string;
    /** The picture's name as the source states it (the mood plate's title). */
    title?: string;
    artist?: string;
    license: 'CC0' | 'CC BY' | 'CC BY-SA' | 'public domain' | string;
    shareAlike: boolean;
} | FileAssetSource | LogoAssetSource;
/**
 * An uploaded, pasted, dropped or fetched file (the intake's default record). `sanitized` records
 * the elements the svg sanitizer dropped from an svg asset (docs/archive/rounds/VECTOR.md 4.2), in document
 * order, once each; absent for a raster and for an svg nothing left.
 */
export type FileAssetSource = {
    kind: 'file';
    sanitized?: {
        removed: string[];
    };
};
/**
 * A company mark from a logo source (docs/archive/rounds/FEATURES.md 4.4; audit-logos 2): the provider and the
 * mark's slug and variant as the source names them, the title, the licence string as recorded on
 * the day of the insert, the brand's site and guidelines, when it was fetched and the digest of the
 * sanitized file; `sanitized` records the elements the sanitizer dropped (4.7), `tint` the kit's
 * text colour written into a mono mark per appearance. The document never carries the source's
 * address: the twins are the deck's own PNG files and `sourceFile` is the sanitized SVG.
 */
export type LogoAssetSource = {
    kind: 'logo';
    provider: 'thesvg';
    slug: string;
    variant: string;
    title: string;
    license: string;
    url?: string;
    guidelines?: string;
    fetchedAt: string;
    /** sha256, hex, of the sanitized SVG the twins were rasterized from */
    digest: string;
    sanitized?: {
        removed: string[];
    };
    tint?: {
        light?: string;
        dark?: string;
    };
};
export type TwoToneTreatment = {
    kind: 'two-tone';
    crop: [number, number, number, number];
    channel?: 'gray' | 'r' | 'g' | 'b';
    invert?: boolean;
    blur?: number;
    autocontrast: 0.5;
    black?: number;
    white?: number;
    gamma?: number;
    minFilter?: number;
    unsharp?: {
        rows: [number, number];
        amount: number;
    };
    polarity: 'dark-ground' | 'light-ground';
    cell: 2;
    bayer: 8;
    resampler: 'lanczos3';
};
export type AssetTreatment = TwoToneTreatment | {
    kind: 'continuous';
    quality: 88 | 92 | 95;
};
export type AssetMetrics = {
    litFraction: number;
    plateClear?: {
        plate: [number, number, number, number];
        nearestLitPx: number;
        litUnder: number;
        litInBand: number;
    };
};
/**
 * A materialized dither variant (gslides-parity SPEC-3 10.1, 10.4; research-3 06 4.5): the files
 * `picture.materialize` wrote for one resolved dither over one source, recorded on the asset
 * because two pictures with the same source and effect share one file; what every export reads.
 */
export type AssetVariant = {
    /** sha256, hex, of the source digest, the resolved PictureDither, the cell and the screen size. */
    key: string;
    /** `assets/<id>.dither-<key12>-light.png` and `-dark.png`, or one neutral file for polarity 'same'. */
    twins: AssetTwins;
    /** The sheet pixels the file covers. */
    size: [number, number];
    /** Cells are cell times scale file pixels. */
    scale: 1 | 2;
    /** The lit fraction; the plate clearance when a plate group sits over it. */
    metrics?: AssetMetrics;
    producedAt: string;
};
export type Asset = {
    id: AssetId;
    role: AssetRole;
    alt: string;
    /**
     * `svg` for a vector picture (docs/archive/rounds/VECTOR.md 4.1): `vector` names its sanitized source file and
     * `twins` the PNG twin at 3x for the surfaces that cannot take a vector (the deck cards, the
     * render route's thumbnails, the PowerPoint's fallback blip). Absent for every raster asset.
     */
    kind?: 'svg';
    /**
     * The sanitized svg file (or the two tinted files of a mono logo, one per appearance) under
     * assets/, what the sheet, the PDF and the web page draw for an svg asset; read through
     * `vectorOf`, never directly, so a ship one logo answers too.
     */
    vector?: AssetTwins;
    /** relative paths under assets/ */
    twins: AssetTwins;
    /** pixels of the stored file; for an svg asset the file's intrinsic size in sheet px (4.1) */
    size: [number, number];
    /** device pixels per sheet px the file was produced at */
    scale: 1 | 2 | 3;
    source: AssetSource;
    treatment?: AssetTreatment;
    /**
     * The continuous original under assets/ that a two-tone treatment re-runs from (asset add
     * --two-tone keeps it as assets/<id>.source.<ext>); the inspector's Dither section and
     * `asset dither` need it, the twins alone cannot be re-toned. Absent for the imported deck,
     * whose sources were not committed (OPENERS.md names them).
     */
    sourceFile?: string;
    /** must appear on the plate for share-alike sources */
    credit?: string;
    inline: InlineRule;
    metrics?: AssetMetrics;
    /** The materialized dither variants by key (SPEC-3 10.1); pruned by `picture.materialize --prune`. */
    variants?: Record<string, AssetVariant>;
    /**
     * A copy of a continuous picture `ASSET_THUMB_WIDTH` px wide, for the surfaces that draw it small
     * (hardening HR-PC#6: the filmstrip's clones choose it through `srcset`). Absent on a picture no
     * wider than that, on svg, two-tone and frame assets, and on every asset added before it, which
     * keep drawing their twin.
     */
    thumb?: AssetThumb;
    ext?: Record<string, unknown>;
};
/** The width of an asset's small copy (HR-PC#6; Kevin's decision of 2026-10-17: 400, not 320). */
export declare const ASSET_THUMB_WIDTH = 400;
/** An asset's small copy: the relative path under assets/ and its pixels. */
type AssetThumb = {
    file: string;
    size: [number, number];
};
/** A variant key: the sha256 hex digest of 06 4.5. */
export declare const ASSET_VARIANT_KEY: RegExp;
export declare const assetTwinsSchema: z.ZodUnion<readonly [z.ZodObject<{
    light: z.ZodString;
    dark: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    neutral: z.ZodString;
}, z.core.$strict>]>;
export declare const assetSourceSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    kind: z.ZodLiteral<"material">;
    materialId: z.ZodString;
    uniforms: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>>;
    size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    timeMs: z.ZodNumber;
    backend: z.ZodEnum<{
        "angle-metal": "angle-metal";
        client: "client";
        swiftshader: "swiftshader";
    }>;
    renderer: z.ZodString;
    recipeKey: z.ZodString;
    frameKey: z.ZodOptional<z.ZodString>;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"capture">;
    url: z.ZodString;
    viewport: z.ZodTuple<[z.ZodLiteral<1440>, z.ZodLiteral<900>], null>;
    scale: z.ZodLiteral<2>;
    theme: z.ZodEnum<{
        both: "both";
        dark: "dark";
        light: "light";
    }>;
    region: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>>;
    recipe: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"photo">;
    origin: z.ZodString;
    title: z.ZodOptional<z.ZodString>;
    artist: z.ZodOptional<z.ZodString>;
    license: z.ZodString;
    shareAlike: z.ZodBoolean;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"file">;
    sanitized: z.ZodOptional<z.ZodObject<{
        removed: z.ZodArray<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"logo">;
    provider: z.ZodLiteral<"thesvg">;
    slug: z.ZodString;
    variant: z.ZodString;
    title: z.ZodString;
    license: z.ZodString;
    url: z.ZodOptional<z.ZodString>;
    guidelines: z.ZodOptional<z.ZodString>;
    fetchedAt: z.ZodString;
    digest: z.ZodString;
    sanitized: z.ZodOptional<z.ZodObject<{
        removed: z.ZodArray<z.ZodString>;
    }, z.core.$strict>>;
    tint: z.ZodOptional<z.ZodObject<{
        light: z.ZodOptional<z.ZodString>;
        dark: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>], "kind">;
export declare const twoToneTreatmentSchema: z.ZodObject<{
    kind: z.ZodLiteral<"two-tone">;
    crop: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
    channel: z.ZodOptional<z.ZodEnum<{
        b: "b";
        g: "g";
        gray: "gray";
        r: "r";
    }>>;
    invert: z.ZodOptional<z.ZodBoolean>;
    blur: z.ZodOptional<z.ZodNumber>;
    autocontrast: z.ZodLiteral<0.5>;
    black: z.ZodOptional<z.ZodNumber>;
    white: z.ZodOptional<z.ZodNumber>;
    gamma: z.ZodOptional<z.ZodNumber>;
    minFilter: z.ZodOptional<z.ZodNumber>;
    unsharp: z.ZodOptional<z.ZodObject<{
        rows: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        amount: z.ZodNumber;
    }, z.core.$strict>>;
    polarity: z.ZodEnum<{
        "dark-ground": "dark-ground";
        "light-ground": "light-ground";
    }>;
    cell: z.ZodLiteral<2>;
    bayer: z.ZodLiteral<8>;
    resampler: z.ZodLiteral<"lanczos3">;
}, z.core.$strict>;
export declare const assetTreatmentSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    kind: z.ZodLiteral<"two-tone">;
    crop: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
    channel: z.ZodOptional<z.ZodEnum<{
        b: "b";
        g: "g";
        gray: "gray";
        r: "r";
    }>>;
    invert: z.ZodOptional<z.ZodBoolean>;
    blur: z.ZodOptional<z.ZodNumber>;
    autocontrast: z.ZodLiteral<0.5>;
    black: z.ZodOptional<z.ZodNumber>;
    white: z.ZodOptional<z.ZodNumber>;
    gamma: z.ZodOptional<z.ZodNumber>;
    minFilter: z.ZodOptional<z.ZodNumber>;
    unsharp: z.ZodOptional<z.ZodObject<{
        rows: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        amount: z.ZodNumber;
    }, z.core.$strict>>;
    polarity: z.ZodEnum<{
        "dark-ground": "dark-ground";
        "light-ground": "light-ground";
    }>;
    cell: z.ZodLiteral<2>;
    bayer: z.ZodLiteral<8>;
    resampler: z.ZodLiteral<"lanczos3">;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"continuous">;
    quality: z.ZodLiteral<88 | 92 | 95>;
}, z.core.$strict>], "kind">;
export declare const assetMetricsSchema: z.ZodObject<{
    litFraction: z.ZodNumber;
    plateClear: z.ZodOptional<z.ZodObject<{
        plate: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
        nearestLitPx: z.ZodNumber;
        litUnder: z.ZodNumber;
        litInBand: z.ZodNumber;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const assetVariantSchema: z.ZodObject<{
    key: z.ZodString;
    twins: z.ZodUnion<readonly [z.ZodObject<{
        light: z.ZodString;
        dark: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        neutral: z.ZodString;
    }, z.core.$strict>]>;
    size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    scale: z.ZodLiteral<1 | 2>;
    metrics: z.ZodOptional<z.ZodObject<{
        litFraction: z.ZodNumber;
        plateClear: z.ZodOptional<z.ZodObject<{
            plate: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
            nearestLitPx: z.ZodNumber;
            litUnder: z.ZodNumber;
            litInBand: z.ZodNumber;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    producedAt: z.ZodString;
}, z.core.$strict>;
export declare const assetSchema: z.ZodObject<{
    id: z.ZodString;
    role: z.ZodEnum<{
        capture: "capture";
        detail: "detail";
        frame: "frame";
        icon: "icon";
        logo: "logo";
        mood: "mood";
        opener: "opener";
        other: "other";
        render: "render";
        thumb: "thumb";
    }>;
    alt: z.ZodString;
    kind: z.ZodOptional<z.ZodLiteral<"svg">>;
    vector: z.ZodOptional<z.ZodUnion<readonly [z.ZodObject<{
        light: z.ZodString;
        dark: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        neutral: z.ZodString;
    }, z.core.$strict>]>>;
    twins: z.ZodUnion<readonly [z.ZodObject<{
        light: z.ZodString;
        dark: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        neutral: z.ZodString;
    }, z.core.$strict>]>;
    size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    scale: z.ZodLiteral<1 | 2 | 3>;
    source: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"material">;
        materialId: z.ZodString;
        uniforms: z.ZodRecord<z.ZodString, z.ZodUnion<readonly [z.ZodNumber, z.ZodArray<z.ZodNumber>, z.ZodString]>>;
        size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        timeMs: z.ZodNumber;
        backend: z.ZodEnum<{
            "angle-metal": "angle-metal";
            client: "client";
            swiftshader: "swiftshader";
        }>;
        renderer: z.ZodString;
        recipeKey: z.ZodString;
        frameKey: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"capture">;
        url: z.ZodString;
        viewport: z.ZodTuple<[z.ZodLiteral<1440>, z.ZodLiteral<900>], null>;
        scale: z.ZodLiteral<2>;
        theme: z.ZodEnum<{
            both: "both";
            dark: "dark";
            light: "light";
        }>;
        region: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>>;
        recipe: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"photo">;
        origin: z.ZodString;
        title: z.ZodOptional<z.ZodString>;
        artist: z.ZodOptional<z.ZodString>;
        license: z.ZodString;
        shareAlike: z.ZodBoolean;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"file">;
        sanitized: z.ZodOptional<z.ZodObject<{
            removed: z.ZodArray<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"logo">;
        provider: z.ZodLiteral<"thesvg">;
        slug: z.ZodString;
        variant: z.ZodString;
        title: z.ZodString;
        license: z.ZodString;
        url: z.ZodOptional<z.ZodString>;
        guidelines: z.ZodOptional<z.ZodString>;
        fetchedAt: z.ZodString;
        digest: z.ZodString;
        sanitized: z.ZodOptional<z.ZodObject<{
            removed: z.ZodArray<z.ZodString>;
        }, z.core.$strict>>;
        tint: z.ZodOptional<z.ZodObject<{
            light: z.ZodOptional<z.ZodString>;
            dark: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>], "kind">;
    treatment: z.ZodOptional<z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"two-tone">;
        crop: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
        channel: z.ZodOptional<z.ZodEnum<{
            b: "b";
            g: "g";
            gray: "gray";
            r: "r";
        }>>;
        invert: z.ZodOptional<z.ZodBoolean>;
        blur: z.ZodOptional<z.ZodNumber>;
        autocontrast: z.ZodLiteral<0.5>;
        black: z.ZodOptional<z.ZodNumber>;
        white: z.ZodOptional<z.ZodNumber>;
        gamma: z.ZodOptional<z.ZodNumber>;
        minFilter: z.ZodOptional<z.ZodNumber>;
        unsharp: z.ZodOptional<z.ZodObject<{
            rows: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            amount: z.ZodNumber;
        }, z.core.$strict>>;
        polarity: z.ZodEnum<{
            "dark-ground": "dark-ground";
            "light-ground": "light-ground";
        }>;
        cell: z.ZodLiteral<2>;
        bayer: z.ZodLiteral<8>;
        resampler: z.ZodLiteral<"lanczos3">;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"continuous">;
        quality: z.ZodLiteral<88 | 92 | 95>;
    }, z.core.$strict>], "kind">>;
    sourceFile: z.ZodOptional<z.ZodString>;
    credit: z.ZodOptional<z.ZodString>;
    inline: z.ZodEnum<{
        native: "native";
        "pass-through": "pass-through";
        "resample-1280": "resample-1280";
        "two-color": "two-color";
    }>;
    metrics: z.ZodOptional<z.ZodObject<{
        litFraction: z.ZodNumber;
        plateClear: z.ZodOptional<z.ZodObject<{
            plate: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
            nearestLitPx: z.ZodNumber;
            litUnder: z.ZodNumber;
            litInBand: z.ZodNumber;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    variants: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodObject<{
        key: z.ZodString;
        twins: z.ZodUnion<readonly [z.ZodObject<{
            light: z.ZodString;
            dark: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            neutral: z.ZodString;
        }, z.core.$strict>]>;
        size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        scale: z.ZodLiteral<1 | 2>;
        metrics: z.ZodOptional<z.ZodObject<{
            litFraction: z.ZodNumber;
            plateClear: z.ZodOptional<z.ZodObject<{
                plate: z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>;
                nearestLitPx: z.ZodNumber;
                litUnder: z.ZodNumber;
                litInBand: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        producedAt: z.ZodString;
    }, z.core.$strict>>>;
    thumb: z.ZodOptional<z.ZodObject<{
        file: z.ZodString;
        size: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strict>>;
    ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
}, z.core.$strict>;
/** The variant twins for a theme, or undefined when no variant carries the key. */
export declare function assetVariantTwin(asset: Asset, key: string, theme: 'light' | 'dark'): string | undefined;
/**
 * True when a block level dither may run on the asset (SPEC-3 10.1): the asset has a continuous
 * source, or carries no two tone treatment (its twins are the continuous picture).
 */
export declare function hasContinuousSource(asset: Asset): boolean;
/** The twin for a theme; a neutral asset serves both. */
export declare function assetTwin(asset: Asset, theme: 'light' | 'dark'): string;
/**
 * The vector files an asset draws as (docs/archive/rounds/VECTOR.md 4.1): `vector` when the record carries it,
 * and for a ship one logo asset (`role: 'logo'`, a `sourceFile` ending in `.svg`, no tint) the
 * untinted `sourceFile` as one neutral file, so the decks already on production draw their logos
 * as vector without a migration. A tinted logo of ship one has no tinted svg on disk and answers
 * nothing (it keeps its PNG twins until it is inserted again). Undefined for every raster asset.
 */
export declare function vectorOf(asset: Pick<Asset, 'vector' | 'role' | 'sourceFile' | 'source'>): AssetTwins | undefined;
/** The vector file for a theme, or undefined for a raster asset (`vectorOf`). */
export declare function assetVector(asset: Asset, theme: 'light' | 'dark'): string | undefined;
export declare function isShareAlike(asset: Asset): boolean;
export {};
