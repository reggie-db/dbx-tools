export declare const DITHER_PATTERNS: readonly ['bayer8', 'bayer4', 'blue64', 'random', 'halftone'];
export type DitherPattern = (typeof DITHER_PATTERNS)[number];
export declare const DITHER_TONES: readonly ['two', 'three', 'original'];
export type DitherTone = (typeof DITHER_TONES)[number];
export declare const DITHER_CELLS: readonly [1, 2, 3, 4];
export type DitherCell = (typeof DITHER_CELLS)[number];
export declare const DITHER_POLARITIES: readonly ['auto', 'dark-ground', 'light-ground', 'same'];
export type DitherPolarity = (typeof DITHER_POLARITIES)[number];
export declare const DITHER_CHANNELS: readonly ['gray', 'r', 'g', 'b'];
export type DitherChannel = (typeof DITHER_CHANNELS)[number];
/** A non destructive dither over a picture's continuous source (SPEC-3 10.1). */
export type PictureDither = {
    /** The threshold texture; bayer8 is the deck's screen, halftone a 45 degree screen of round dots. */
    pattern: DitherPattern;
    /** Ink and paper, three tones with titanium in the middle, or the picture's own colours posterised. */
    tone?: DitherTone;
    /** The posterise steps for tone 'original', 2 to 7. */
    steps?: number;
    /** Sheet pixels per cell; 2 is the deck's cell. */
    cell?: DitherCell;
    /** The dithered plane's opacity over the continuous picture, 0 to 1; 1 is the pure two tone. */
    strength?: number;
    /** The tone LUT's ink point: values at or below it become ink. */
    black?: number;
    /** The tone LUT's paper point: values at or above it become paper. */
    white?: number;
    /** The midtones; below 1 lifts them. */
    gamma?: number;
    /** Source inversion before the tone stages. */
    invert?: boolean;
    /** Which theme the positive image serves; auto picks by the lit fraction; same writes one neutral variant. */
    polarity?: DitherPolarity;
    /** Advanced: a blur in source pixels of the 1800 px scaled source; two of the deck's pictures used 0.6. */
    blur?: number;
    /** Advanced ("Thicken"): a minimum filter radius in source pixels. */
    minFilter?: number;
    /** Advanced: the channel read as the tone. */
    channel?: DitherChannel;
    /** Advanced: the hash seed of pattern 'random', a 32 bit integer; 0 so two writers agree. */
    seed?: number;
};
/** Every field resolved; what the pipeline, the variant key and the Format options section read. */
export type ResolvedDither = Required<PictureDither>;
/** The defaults when a field is absent (SPEC-3 10.1); the identity of the Format options section (0.37). */
export declare const DITHER_DEFAULTS: Readonly<Omit<ResolvedDither, 'pattern'>>;
/** The pattern the toggle writes (SPEC-3 10.1). */
export declare const DITHER_DEFAULT_PATTERN: DitherPattern;
/**
 * The Photograph preset (SPEC-3 0.37): the middle of the GT deck's recorded ranges, what the
 * Background dialog's Dither toggle writes beside `pattern`. The Format options panel highlights
 * the Photograph row when black, white and gamma equal these and the Neutral row when they equal
 * the defaults; no preset is stored.
 */
export declare const DITHER_PHOTOGRAPH_PRESET: {
    readonly black: 120;
    readonly white: 230;
    readonly gamma: 0.9;
};
/** The dither the toggle writes: the pattern alone, every other value a default. */
export declare const DITHER_TOGGLE_VALUE: PictureDither;
/** The dither the Background dialog's toggle writes: the pattern and the Photograph numbers. */
export declare const DITHER_PHOTOGRAPH_VALUE: PictureDither;
/** Every field with its default filled in. */
export declare function resolveDither(dither: PictureDither): ResolvedDither;
/** The preset row the Format options section highlights (0.36): by equality, never a stored field. */
export declare function ditherPresetOf(dither: PictureDither): 'photograph' | 'neutral' | null;
/**
 * The sentence the validator and the actions refuse a block dither with when the asset carries a
 * two tone treatment and no continuous source (SPEC-3 10.1); `asset.add --replace-source` attaches
 * one.
 */
export declare const DITHER_NO_SOURCE_MESSAGE = "the asset has no continuous source (sourceFile); the committed twins are already dithered";
