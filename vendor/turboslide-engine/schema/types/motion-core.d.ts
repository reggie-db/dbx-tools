export declare const EFFECT_ROLES: readonly ['enter', 'emphasis', 'exit'];
export type EffectRole = (typeof EFFECT_ROLES)[number];
/** click opens a new step; with starts at the previous effect's start; after at its end. */
export declare const EFFECT_STARTS: readonly ['click', 'with', 'after'];
export type EffectStart = (typeof EFFECT_STARTS)[number];
/** The block presets; an exit plays its preset backwards, so one list serves enter and exit. */
export declare const BLOCK_PRESETS: readonly ['fade', 'rise-in', 'slide-in', 'pop-in', 'wipe', 'draw'];
/** The emphasis presets: no visibility change. */
export declare const EMPHASIS_PRESETS: readonly ['push-in', 'float', 'pulse'];
/** The text presets, Glyphfield's six text entrances less none; each sets `split` itself. */
export declare const TEXT_PRESETS: readonly ['type-on', 'word-rise', 'line-reveal', 'glyph-stagger', 'tracking-in'];
export declare const EFFECT_PRESETS: readonly ["fade", "rise-in", "slide-in", "pop-in", "wipe", "draw", "push-in", "float", "pulse", "type-on", "word-rise", "line-reveal", "glyph-stagger", "tracking-in"];
export type EffectPreset = (typeof EFFECT_PRESETS)[number];
export type TextPreset = (typeof TEXT_PRESETS)[number];
export declare const SPLIT_UNITS: readonly ['line', 'word', 'glyph'];
export type SplitUnit = (typeof SPLIT_UNITS)[number];
/** The unit each text preset animates; a staggerMs of 0 spreads the starts over half the duration (Glyphfield). */
export declare const TEXT_PRESET_SPLIT: Readonly<Record<TextPreset, Split>>;
export declare const DIRECTIONS: readonly ['left', 'right', 'top', 'bottom'];
export type Direction = (typeof DIRECTIONS)[number];
export declare const EASING_NAMES: readonly ['linear', 'ease-out-expo', 'ease-in-out', 'overshoot'];
export type EasingName = (typeof EASING_NAMES)[number];
export type CubicBezier = [number, number, number, number];
export type Easing = EasingName | CubicBezier;
/** Glyphfield's easing constants as cubic Béziers. */
export declare const EASING_CURVES: Readonly<Record<EasingName, CubicBezier>>;
/**
 * The slide transitions: ten of Glyphfield's twelve transition packages under their names, and
 * none. morph-fade and type-delete stay out, since both morph one text scene into the next.
 * Absent keeps today's 120 ms fade and rise.
 */
export declare const TRANSITION_NAMES: readonly ['none', 'crossfade', 'slide-fade', 'rise-fade', 'scale-fade', 'zoom-through', 'blur-swipe', 'flip-fade', 'spring-pop', 'rotate-fade', 'drift-fade'];
export type TransitionName = (typeof TRANSITION_NAMES)[number];
/** The bounds of section 2.2: Glyphfield's limits for keyframes and length. */
export declare const MOTION_LIMITS: {
    readonly effectsPerSlide: 200;
    readonly keyframesPerEffect: 32;
    readonly propertiesPerKeyframe: 16;
    readonly durationMs: 60000;
    readonly delayMs: 60000;
    readonly staggerMs: 2000;
    readonly repeat: 100;
    readonly transitionMs: 3000;
    readonly advanceMs: 600000;
    readonly pathCommands: 64;
    readonly pathLength: 4000;
    readonly splitUnits: 400;
};
/** The default length of an effect an agent or the Animate command adds without one. */
export declare const DEFAULT_EFFECT_MS = 500;
export type Keyframe = {
    /** 0 to 1 across the effect, rising from one keyframe to the next */
    at: number;
    /** CSS property to value; a custom property (`--x`) is allowed */
    style: Record<string, string>;
    /** the easing from this keyframe to the next */
    easing?: Easing;
};
export type PresetMotion = {
    preset: EffectPreset;
    from?: Direction;
    amount?: number;
};
export type KeyframesMotion = {
    keyframes: Keyframe[];
};
/** `path` is SVG path data in sheet px, M L C Q and Z only; `rotate` turns the block along the path. */
export type PathMotion = {
    path: string;
    rotate?: true;
};
export type EffectMotion = PresetMotion | KeyframesMotion | PathMotion;
export type Split = {
    by: SplitUnit;
    staggerMs: number;
};
export type Effect = {
    id: string;
    block: string;
    role: EffectRole;
    motion: EffectMotion;
    start: EffectStart;
    delayMs?: number;
    durationMs: number;
    easing?: Easing;
    /** Emphasis only: a count, or 'slide' to repeat until the slide leaves. */
    repeat?: number | 'slide';
    /** Text blocks only: one animation per unit, `staggerMs` apart. */
    split?: Split;
};
export type Transition = {
    name: TransitionName;
    durationMs: number;
    from?: Direction;
};
/** Leave the slide `afterMs` after the end of its last step. */
export type Advance = {
    afterMs: number;
};
/** The slide fields this module reads. */
export type MotionFields = {
    effects?: Effect[];
    transition?: Transition;
    advance?: Advance;
};
/** A CSS property name: a lower case name with an optional vendor dash, or a custom property. */
export declare const MOTION_PROPERTY: RegExp;
/**
 * Why a keyframe value is refused, or null. The value runs inside the block only: no markup
 * opener (`safeStyleText`), no declaration or rule break, no script URL or `expression(`, no
 * `@import`, and `url()` only for the deck's assets or an inline picture. `position` cannot be
 * fixed or sticky, so an effect never lifts a block over the editor's chrome.
 */
export declare function keyframeValueProblem(property: string, value: string): string | null;
/** The number of drawing commands in SVG path data, or null when it holds anything but M L C Q Z and numbers. */
export declare function pathCommandCount(path: string): number | null;
/** Why an effect's fields do not fit together, or null (the refinements zod cannot state per field). */
export declare function effectProblem(effect: Omit<Effect, 'id'>): string | null;
/** The cubic Bézier an easing names. */
export declare function easingCurve(easing: Easing | undefined): CubicBezier;
/** The split an effect animates by: its own, else its text preset's, else none. */
export declare function effectSplit(effect: Pick<Effect, 'motion' | 'split'>): Split | undefined;
/** The slide's transition: its own, else the deck's, else none (today's 120 ms fade and rise). */
export declare function slideTransition(defaults: {
    transition?: Transition;
} | undefined, slide: MotionFields): Transition | undefined;
/** The slide's timed advance: its own, else the deck's, else none (the slide waits for a click). */
export declare function slideAdvance(defaults: {
    advance?: Advance;
} | undefined, slide: MotionFields): Advance | undefined;
export type ScheduledEffect = {
    id: string;
    block: string;
    role: EffectRole;
    /** the step that plays it: 0 before the first click, k after click k */
    step: number;
    /** ms since the slide appeared */
    startMs: number;
    /** the end of one run; an emphasis repeated until the slide leaves ends its first run here */
    endMs: number;
};
export type Segment = {
    step: number;
    startMs: number;
    endMs: number;
};
export type Schedule = {
    /** the transition's length; segment 0's effects start after it */
    transitionMs: number;
    /** the clicks the slide waits for */
    steps: number;
    /** segment 0, then one per click */
    segments: Segment[];
    /** every effect whose block is on the slide, in order; a dangling effect is skipped */
    effects: ScheduledEffect[];
    /** the end of the last segment */
    lengthMs: number;
};
export type ScheduleOptions = {
    /** The time of each click; absent clicks sit at the end of the previous segment (the rehearsal). */
    clicks?: ReadonlyArray<number>;
    /** The slide's resolved transition (`slideTransition`). */
    transition?: Transition;
    /** The block ids on the slide; an effect whose block is not among them is skipped. Absent keeps every effect. */
    blocks?: ReadonlySet<string>;
};
/**
 * The rehearsal timeline of a slide (2.1): segment 0 starts at 0 with the transition, each click
 * effect opens a segment at its click (by default the end of the previous segment), `with` starts
 * at the previous effect's start and `after` at its end, each plus its delay.
 */
export declare function scheduleOf(slide: MotionFields, options?: ScheduleOptions): Schedule;
/**
 * Which blocks show after step `step` (0 is the state once segment 0 has played), by block id,
 * for the blocks that have an enter or exit effect; every other block shows. A block whose first
 * visibility effect is an enter is hidden until it plays; an exit hides it once it has played.
 */
export declare function stateAt(schedule: Schedule, step: number): Record<string, boolean>;
/** A fresh effect id on the slide: fx-1, fx-2, ... */
export declare function freeEffectId(effects: ReadonlyArray<Pick<Effect, 'id'>>): string;
/** The effects with one moved to `index` (clamped). */
export declare function moveEffect(effects: ReadonlyArray<Effect>, effectId: string, index: number): Effect[];
/**
 * The effects after blocks are removed: the removed blocks' effects go with them, as block.remove
 * writes. Answers the same array when nothing targeted them.
 */
export declare function effectsWithoutBlocks(effects: ReadonlyArray<Effect>, removed: ReadonlySet<string>): Effect[];
/**
 * The effects after blocks are duplicated: each copied block's effects are copied under new ids
 * onto the copy, after the originals, as block.duplicate writes.
 */
export declare function effectsWithCopies(effects: ReadonlyArray<Effect>, copies: ReadonlyMap<string, string>): Effect[];
/** The number of units a split animates in a block's plain text; lines are bounded by words. */
export declare function splitUnitCount(text: string, by: SplitUnit): number;
