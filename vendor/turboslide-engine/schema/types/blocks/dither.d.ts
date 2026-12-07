import { z } from 'zod';
export type { DitherCell, DitherChannel, DitherPattern, DitherPolarity, DitherTone, PictureDither, ResolvedDither, } from './dither-values.ts';
export { DITHER_CELLS, DITHER_CHANNELS, DITHER_DEFAULT_PATTERN, DITHER_DEFAULTS, DITHER_NO_SOURCE_MESSAGE, DITHER_PATTERNS, DITHER_PHOTOGRAPH_PRESET, DITHER_PHOTOGRAPH_VALUE, DITHER_POLARITIES, DITHER_TOGGLE_VALUE, DITHER_TONES, ditherPresetOf, resolveDither, } from './dither-values.ts';
export declare const pictureDitherSchema: z.ZodObject<{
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
}, z.core.$strict>;
/** The inspector field: the dither, or none. */
export declare const pictureDitherField: z.ZodOptional<z.ZodObject<{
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
