import { z } from 'zod';
import type { Effect } from './motion-core.ts';
export * from './motion-core.ts';
export declare const keyframeSchema: z.ZodObject<{
    at: z.ZodNumber;
    style: z.ZodRecord<z.ZodString, z.ZodString>;
    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
        "ease-in-out": "ease-in-out";
        "ease-out-expo": "ease-out-expo";
        linear: "linear";
        overshoot: "overshoot";
    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
}, z.core.$strict>;
export declare const presetMotionSchema: z.ZodObject<{
    preset: z.ZodEnum<{
        draw: "draw";
        fade: "fade";
        float: "float";
        "glyph-stagger": "glyph-stagger";
        "line-reveal": "line-reveal";
        "pop-in": "pop-in";
        pulse: "pulse";
        "push-in": "push-in";
        "rise-in": "rise-in";
        "slide-in": "slide-in";
        "tracking-in": "tracking-in";
        "type-on": "type-on";
        wipe: "wipe";
        "word-rise": "word-rise";
    }>;
    from: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        left: "left";
        right: "right";
        top: "top";
    }>>;
    amount: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const keyframesMotionSchema: z.ZodObject<{
    keyframes: z.ZodArray<z.ZodObject<{
        at: z.ZodNumber;
        style: z.ZodRecord<z.ZodString, z.ZodString>;
        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
            "ease-in-out": "ease-in-out";
            "ease-out-expo": "ease-out-expo";
            linear: "linear";
            overshoot: "overshoot";
        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
    }, z.core.$strict>>;
}, z.core.$strict>;
export declare const pathMotionSchema: z.ZodObject<{
    path: z.ZodString;
    rotate: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strict>;
export declare const effectMotionSchema: z.ZodUnion<readonly [z.ZodObject<{
    preset: z.ZodEnum<{
        draw: "draw";
        fade: "fade";
        float: "float";
        "glyph-stagger": "glyph-stagger";
        "line-reveal": "line-reveal";
        "pop-in": "pop-in";
        pulse: "pulse";
        "push-in": "push-in";
        "rise-in": "rise-in";
        "slide-in": "slide-in";
        "tracking-in": "tracking-in";
        "type-on": "type-on";
        wipe: "wipe";
        "word-rise": "word-rise";
    }>;
    from: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        left: "left";
        right: "right";
        top: "top";
    }>>;
    amount: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>, z.ZodObject<{
    keyframes: z.ZodArray<z.ZodObject<{
        at: z.ZodNumber;
        style: z.ZodRecord<z.ZodString, z.ZodString>;
        easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
            "ease-in-out": "ease-in-out";
            "ease-out-expo": "ease-out-expo";
            linear: "linear";
            overshoot: "overshoot";
        }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
    }, z.core.$strict>>;
}, z.core.$strict>, z.ZodObject<{
    path: z.ZodString;
    rotate: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strict>]>;
export declare const splitSchema: z.ZodObject<{
    by: z.ZodEnum<{
        glyph: "glyph";
        line: "line";
        word: "word";
    }>;
    staggerMs: z.ZodNumber;
}, z.core.$strict>;
export declare const effectSchema: z.ZodObject<{
    id: z.ZodString;
    block: z.ZodString;
    role: z.ZodEnum<{
        emphasis: "emphasis";
        enter: "enter";
        exit: "exit";
    }>;
    motion: z.ZodUnion<readonly [z.ZodObject<{
        preset: z.ZodEnum<{
            draw: "draw";
            fade: "fade";
            float: "float";
            "glyph-stagger": "glyph-stagger";
            "line-reveal": "line-reveal";
            "pop-in": "pop-in";
            pulse: "pulse";
            "push-in": "push-in";
            "rise-in": "rise-in";
            "slide-in": "slide-in";
            "tracking-in": "tracking-in";
            "type-on": "type-on";
            wipe: "wipe";
            "word-rise": "word-rise";
        }>;
        from: z.ZodOptional<z.ZodEnum<{
            bottom: "bottom";
            left: "left";
            right: "right";
            top: "top";
        }>>;
        amount: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>, z.ZodObject<{
        keyframes: z.ZodArray<z.ZodObject<{
            at: z.ZodNumber;
            style: z.ZodRecord<z.ZodString, z.ZodString>;
            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                "ease-in-out": "ease-in-out";
                "ease-out-expo": "ease-out-expo";
                linear: "linear";
                overshoot: "overshoot";
            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        path: z.ZodString;
        rotate: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>]>;
    start: z.ZodEnum<{
        after: "after";
        click: "click";
        with: "with";
    }>;
    delayMs: z.ZodOptional<z.ZodNumber>;
    durationMs: z.ZodNumber;
    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
        "ease-in-out": "ease-in-out";
        "ease-out-expo": "ease-out-expo";
        linear: "linear";
        overshoot: "overshoot";
    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
    split: z.ZodOptional<z.ZodObject<{
        by: z.ZodEnum<{
            glyph: "glyph";
            line: "line";
            word: "word";
        }>;
        staggerMs: z.ZodNumber;
    }, z.core.$strict>>;
}, z.core.$strict>;
/** An effect as motion.add takes it: no id, the action answers one. */
export declare const newEffectSchema: z.ZodObject<{
    block: z.ZodString;
    role: z.ZodEnum<{
        emphasis: "emphasis";
        enter: "enter";
        exit: "exit";
    }>;
    motion: z.ZodUnion<readonly [z.ZodObject<{
        preset: z.ZodEnum<{
            draw: "draw";
            fade: "fade";
            float: "float";
            "glyph-stagger": "glyph-stagger";
            "line-reveal": "line-reveal";
            "pop-in": "pop-in";
            pulse: "pulse";
            "push-in": "push-in";
            "rise-in": "rise-in";
            "slide-in": "slide-in";
            "tracking-in": "tracking-in";
            "type-on": "type-on";
            wipe: "wipe";
            "word-rise": "word-rise";
        }>;
        from: z.ZodOptional<z.ZodEnum<{
            bottom: "bottom";
            left: "left";
            right: "right";
            top: "top";
        }>>;
        amount: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>, z.ZodObject<{
        keyframes: z.ZodArray<z.ZodObject<{
            at: z.ZodNumber;
            style: z.ZodRecord<z.ZodString, z.ZodString>;
            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                "ease-in-out": "ease-in-out";
                "ease-out-expo": "ease-out-expo";
                linear: "linear";
                overshoot: "overshoot";
            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        path: z.ZodString;
        rotate: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>]>;
    start: z.ZodOptional<z.ZodEnum<{
        after: "after";
        click: "click";
        with: "with";
    }>>;
    delayMs: z.ZodOptional<z.ZodNumber>;
    durationMs: z.ZodOptional<z.ZodNumber>;
    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
        "ease-in-out": "ease-in-out";
        "ease-out-expo": "ease-out-expo";
        linear: "linear";
        overshoot: "overshoot";
    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
    split: z.ZodOptional<z.ZodObject<{
        by: z.ZodEnum<{
            glyph: "glyph";
            line: "line";
            word: "word";
        }>;
        staggerMs: z.ZodNumber;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type NewEffect = z.infer<typeof newEffectSchema>;
export declare const effectsSchema: z.ZodArray<z.ZodObject<{
    id: z.ZodString;
    block: z.ZodString;
    role: z.ZodEnum<{
        emphasis: "emphasis";
        enter: "enter";
        exit: "exit";
    }>;
    motion: z.ZodUnion<readonly [z.ZodObject<{
        preset: z.ZodEnum<{
            draw: "draw";
            fade: "fade";
            float: "float";
            "glyph-stagger": "glyph-stagger";
            "line-reveal": "line-reveal";
            "pop-in": "pop-in";
            pulse: "pulse";
            "push-in": "push-in";
            "rise-in": "rise-in";
            "slide-in": "slide-in";
            "tracking-in": "tracking-in";
            "type-on": "type-on";
            wipe: "wipe";
            "word-rise": "word-rise";
        }>;
        from: z.ZodOptional<z.ZodEnum<{
            bottom: "bottom";
            left: "left";
            right: "right";
            top: "top";
        }>>;
        amount: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>, z.ZodObject<{
        keyframes: z.ZodArray<z.ZodObject<{
            at: z.ZodNumber;
            style: z.ZodRecord<z.ZodString, z.ZodString>;
            easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
                "ease-in-out": "ease-in-out";
                "ease-out-expo": "ease-out-expo";
                linear: "linear";
                overshoot: "overshoot";
            }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        path: z.ZodString;
        rotate: z.ZodOptional<z.ZodLiteral<true>>;
    }, z.core.$strict>]>;
    start: z.ZodEnum<{
        after: "after";
        click: "click";
        with: "with";
    }>;
    delayMs: z.ZodOptional<z.ZodNumber>;
    durationMs: z.ZodNumber;
    easing: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
        "ease-in-out": "ease-in-out";
        "ease-out-expo": "ease-out-expo";
        linear: "linear";
        overshoot: "overshoot";
    }>, z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>]>>;
    repeat: z.ZodOptional<z.ZodUnion<readonly [z.ZodNumber, z.ZodLiteral<"slide">]>>;
    split: z.ZodOptional<z.ZodObject<{
        by: z.ZodEnum<{
            glyph: "glyph";
            line: "line";
            word: "word";
        }>;
        staggerMs: z.ZodNumber;
    }, z.core.$strict>>;
}, z.core.$strict>>;
export declare const transitionSchema: z.ZodObject<{
    name: z.ZodEnum<{
        "blur-swipe": "blur-swipe";
        crossfade: "crossfade";
        "drift-fade": "drift-fade";
        "flip-fade": "flip-fade";
        none: "none";
        "rise-fade": "rise-fade";
        "rotate-fade": "rotate-fade";
        "scale-fade": "scale-fade";
        "slide-fade": "slide-fade";
        "spring-pop": "spring-pop";
        "zoom-through": "zoom-through";
    }>;
    durationMs: z.ZodNumber;
    from: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        left: "left";
        right: "right";
        top: "top";
    }>>;
}, z.core.$strict>;
export declare const advanceSchema: z.ZodObject<{
    afterMs: z.ZodNumber;
}, z.core.$strict>;
/** The effect motion.add writes: the defaults filled, the id answered. */
export declare function effectFromInput(input: NewEffect, id: string): Effect;
