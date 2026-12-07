import { z } from 'zod';
import type { BlockId, SlideId } from './ids.ts';
import type { Mutation } from './mutations.ts';
import type { FindingKind, RuleId } from './rules.ts';
/** 3 must fix (the gate), 2 should fix, 1 polish */
export type Severity = 1 | 2 | 3;
export type FindingSource = 'lint' | `judge:${string}` | 'skeptic';
export type Finding = {
    id: string;
    rule: RuleId;
    severity: Severity;
    kind: FindingKind;
    slideId: SlideId;
    blockId?: BlockId;
    path?: string;
    theme?: 'light' | 'dark';
    evidence: {
        text?: string;
        box?: [number, number, number, number];
        measured?: Record<string, number>;
        image?: string;
    };
    /** prose a fixer acts on without judgment */
    proposal: string;
    /** present when the fix is mechanical; turboslide fix and the inspector's Fix button apply it */
    fix?: Mutation[];
    source: FindingSource;
};
export declare const severitySchema: z.ZodLiteral<1 | 2 | 3>;
export declare const findingSchema: z.ZodObject<{
    id: z.ZodString;
    rule: z.ZodEnum<{
        "asset/credit-on-plate": "asset/credit-on-plate";
        "asset/license-missing": "asset/license-missing";
        "asset/stretched": "asset/stretched";
        "asset/twin-or-border": "asset/twin-or-border";
        "chart/size": "chart/size";
        "color/off-palette": "color/off-palette";
        "color/semantic-icons-only": "color/semantic-icons-only";
        "color/tokens-only": "color/tokens-only";
        "contrast/both-themes": "contrast/both-themes";
        "copy/contrast-pair": "copy/contrast-pair";
        "copy/empty-placeholder": "copy/empty-placeholder";
        "copy/full-sentence-caption": "copy/full-sentence-caption";
        "copy/heading-is-name": "copy/heading-is-name";
        "copy/heading-period": "copy/heading-period";
        "copy/metaphor-candidate": "copy/metaphor-candidate";
        "copy/no-em-dash": "copy/no-em-dash";
        "copy/no-exclamation": "copy/no-exclamation";
        "copy/no-eyebrow": "copy/no-eyebrow";
        "copy/sentence-case": "copy/sentence-case";
        "copy/token-first": "copy/token-first";
        "count/hard-coded": "count/hard-coded";
        "dia/fit-slot": "dia/fit-slot";
        "dia/half-pixel": "dia/half-pixel";
        "dia/label-clearance": "dia/label-clearance";
        "dia/stroke-grammar": "dia/stroke-grammar";
        "escape/html-block": "escape/html-block";
        "export/non-native": "export/non-native";
        "freeform/off-sheet": "freeform/off-sheet";
        "freeform/overlap": "freeform/overlap";
        "html/sanitize": "html/sanitize";
        "icon/known": "icon/known";
        "icon/placement": "icon/placement";
        "layout/columns-aligned": "layout/columns-aligned";
        "layout/empty-half": "layout/empty-half";
        "layout/freeform": "layout/freeform";
        "layout/pair-gaps": "layout/pair-gaps";
        "lines/law": "lines/law";
        "numbers/contradiction": "numbers/contradiction";
        "opener/sentence-lists-section": "opener/sentence-lists-section";
        "picture/blank-twin": "picture/blank-twin";
        "picture/mood-placement": "picture/mood-placement";
        "picture/plate-clear": "picture/plate-clear";
        "rows/key-snap": "rows/key-snap";
        "rows/two-lines": "rows/two-lines";
        "scales/marker-equals-value": "scales/marker-equals-value";
        "sheet/overflow": "sheet/overflow";
        "sheet/rail-touch": "sheet/rail-touch";
        "sheet/thumb-legible": "sheet/thumb-legible";
        "table/size": "table/size";
        "text/overflow": "text/overflow";
        "type/face": "type/face";
        "type/floor-15": "type/floor-15";
        "type/ladder": "type/ladder";
        "type/sizes-ladder": "type/sizes-ladder";
        "type/svg-label-min": "type/svg-label-min";
        "type/weight-cap": "type/weight-cap";
    }>;
    severity: z.ZodLiteral<1 | 2 | 3>;
    kind: z.ZodEnum<{
        accuracy: "accuracy";
        copy: "copy";
        defect: "defect";
        diagram: "diagram";
        polish: "polish";
    }>;
    slideId: z.ZodString;
    blockId: z.ZodOptional<z.ZodString>;
    path: z.ZodOptional<z.ZodString>;
    theme: z.ZodOptional<z.ZodEnum<{
        dark: "dark";
        light: "light";
    }>>;
    evidence: z.ZodObject<{
        text: z.ZodOptional<z.ZodString>;
        box: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber, z.ZodNumber, z.ZodNumber], null>>;
        measured: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodNumber>>;
        image: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    proposal: z.ZodString;
    fix: z.ZodOptional<z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
        op: z.ZodLiteral<"slide.insert">;
        sectionId: z.ZodString;
        after: z.ZodOptional<z.ZodString>;
        slide: z.ZodDiscriminatedUnion<[z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"content">;
            layout: z.ZodDiscriminatedUnion<[z.ZodObject<{
                type: z.ZodLiteral<"cols">;
                ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                    left: z.ZodNumber;
                }, z.core.$strict>, z.ZodObject<{
                    right: z.ZodNumber;
                }, z.core.$strict>]>;
                gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    start: "start";
                }>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"split">;
                gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                    cols: z.ZodLiteral<"4/8" | "5/7">;
                    align: z.ZodOptional<z.ZodEnum<{
                        baseline: "baseline";
                        start: "start";
                    }>>;
                }, z.core.$strict>]>>;
                body: z.ZodOptional<z.ZodObject<{
                    align: z.ZodEnum<{
                        center: "center";
                        end: "end";
                        start: "start";
                    }>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"center">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"left-mid">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"stack">;
                gap: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"freeform">;
            }, z.core.$strict>], "type">;
            slots: z.ZodRecord<z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                right: "right";
            }> & z.core.$partial, z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"opener">;
            sectionId: z.ZodString;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"mood">;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"closing">;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
            mark: z.ZodOptional<z.ZodObject<{
                w: z.ZodNumber;
                h: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"title">;
            mark: z.ZodObject<{
                w: z.ZodNumber;
                h: z.ZodNumber;
            }, z.core.$strict>;
            heading: z.ZodString;
            lead: z.ZodString;
            typography: z.ZodOptional<z.ZodObject<{
                heading: z.ZodOptional<z.ZodObject<{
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
                lead: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"statement">;
            big: z.ZodString;
            measure: z.ZodOptional<z.ZodNumber>;
            typography: z.ZodOptional<z.ZodObject<{
                big: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
        }, z.core.$strict>], "kind">;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"slide.remove">;
        slideId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"slide.move">;
        slideId: z.ZodString;
        sectionId: z.ZodString;
        after: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"slide.set">;
        slideId: z.ZodString;
        path: z.ZodString;
        value: z.ZodOptional<z.ZodUnknown>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"slide.replace">;
        slideId: z.ZodString;
        slide: z.ZodDiscriminatedUnion<[z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"content">;
            layout: z.ZodDiscriminatedUnion<[z.ZodObject<{
                type: z.ZodLiteral<"cols">;
                ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                    left: z.ZodNumber;
                }, z.core.$strict>, z.ZodObject<{
                    right: z.ZodNumber;
                }, z.core.$strict>]>;
                gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                align: z.ZodOptional<z.ZodEnum<{
                    center: "center";
                    start: "start";
                }>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"split">;
                gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                    cols: z.ZodLiteral<"4/8" | "5/7">;
                    align: z.ZodOptional<z.ZodEnum<{
                        baseline: "baseline";
                        start: "start";
                    }>>;
                }, z.core.$strict>]>>;
                body: z.ZodOptional<z.ZodObject<{
                    align: z.ZodEnum<{
                        center: "center";
                        end: "end";
                        start: "start";
                    }>;
                }, z.core.$strict>>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"center">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"left-mid">;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"stack">;
                gap: z.ZodOptional<z.ZodNumber>;
            }, z.core.$strict>, z.ZodObject<{
                type: z.ZodLiteral<"freeform">;
            }, z.core.$strict>], "type">;
            slots: z.ZodRecord<z.ZodEnum<{
                body: "body";
                head: "head";
                headLeft: "headLeft";
                headRight: "headRight";
                left: "left";
                main: "main";
                right: "right";
            }> & z.core.$partial, z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"opener">;
            sectionId: z.ZodString;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"mood">;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"closing">;
            picture: z.ZodObject<{
                asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                fit: z.ZodLiteral<"cover">;
                position: z.ZodOptional<z.ZodEnum<{
                    bottom: "bottom";
                    center: "center";
                    top: "top";
                }>>;
            }, z.core.$strict>;
            plate: z.ZodObject<{
                side: z.ZodEnum<{
                    "lower-left": "lower-left";
                    "lower-right": "lower-right";
                    "upper-left": "upper-left";
                }>;
                maxWidth: z.ZodLiteral<560 | 720 | 740>;
                blocks: z.ZodArray<z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>>;
            }, z.core.$strict>;
            mark: z.ZodOptional<z.ZodObject<{
                w: z.ZodNumber;
                h: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"title">;
            mark: z.ZodObject<{
                w: z.ZodNumber;
                h: z.ZodNumber;
            }, z.core.$strict>;
            heading: z.ZodString;
            lead: z.ZodString;
            typography: z.ZodOptional<z.ZodObject<{
                heading: z.ZodOptional<z.ZodObject<{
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
                lead: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
        }, z.core.$strict>, z.ZodObject<{
            schemaVersion: z.ZodLiteral<1>;
            schemaMinor: z.ZodOptional<z.ZodNumber>;
            id: z.ZodString;
            title: z.ZodOptional<z.ZodString>;
            notes: z.ZodOptional<z.ZodString>;
            tags: z.ZodOptional<z.ZodArray<z.ZodString>>;
            skip: z.ZodOptional<z.ZodLiteral<true>>;
            counter: z.ZodOptional<z.ZodEnum<{
                off: "off";
                on: "on";
            }>>;
            play: z.ZodOptional<z.ZodEnum<{
                hold: "hold";
                play: "play";
            }>>;
            template: z.ZodOptional<z.ZodEnum<{
                "big-number": "big-number";
                blank: "blank";
                board: "board";
                closing: "closing";
                cols: "cols";
                details: "details";
                figure: "figure";
                matrix: "matrix";
                mood: "mood";
                "one-column": "one-column";
                opener: "opener";
                pair: "pair";
                plain: "plain";
                rows: "rows";
                "section-description": "section-description";
                split: "split";
                statement: "statement";
                "subtitle-body": "subtitle-body";
                table: "table";
                tiles: "tiles";
                title: "title";
                "title-only": "title-only";
            }>>;
            background: z.ZodOptional<z.ZodObject<{
                color: z.ZodUnion<readonly [z.ZodEnum<{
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
            }, z.core.$strict>>;
            html: z.ZodOptional<z.ZodObject<{
                css: z.ZodOptional<z.ZodString>;
                markup: z.ZodOptional<z.ZodString>;
                layer: z.ZodOptional<z.ZodEnum<{
                    over: "over";
                    under: "under";
                }>>;
            }, z.core.$strict>>;
            grammar: z.ZodOptional<z.ZodObject<{
                kind: z.ZodEnum<{
                    closing: "closing";
                    content: "content";
                    mood: "mood";
                    opener: "opener";
                    statement: "statement";
                    title: "title";
                }>;
                layout: z.ZodOptional<z.ZodLazy<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    type: z.ZodLiteral<"cols">;
                    ratio: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
                        left: z.ZodNumber;
                    }, z.core.$strict>, z.ZodObject<{
                        right: z.ZodNumber;
                    }, z.core.$strict>]>;
                    gap: z.ZodOptional<z.ZodLiteral<48 | 56 | 72>>;
                    align: z.ZodOptional<z.ZodEnum<{
                        center: "center";
                        start: "start";
                    }>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"split">;
                    gap: z.ZodOptional<z.ZodLiteral<26 | 32 | 36 | 40 | 44 | 56>>;
                    head: z.ZodOptional<z.ZodUnion<readonly [z.ZodLiteral<"single">, z.ZodObject<{
                        cols: z.ZodLiteral<"4/8" | "5/7">;
                        align: z.ZodOptional<z.ZodEnum<{
                            baseline: "baseline";
                            start: "start";
                        }>>;
                    }, z.core.$strict>]>>;
                    body: z.ZodOptional<z.ZodObject<{
                        align: z.ZodEnum<{
                            center: "center";
                            end: "end";
                            start: "start";
                        }>;
                    }, z.core.$strict>>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"center">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"left-mid">;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"stack">;
                    gap: z.ZodOptional<z.ZodNumber>;
                }, z.core.$strict>, z.ZodObject<{
                    type: z.ZodLiteral<"freeform">;
                }, z.core.$strict>], "type">>>;
                slots: z.ZodOptional<z.ZodRecord<z.ZodEnum<{
                    body: "body";
                    head: "head";
                    headLeft: "headLeft";
                    headRight: "headRight";
                    left: "left";
                    main: "main";
                    plate: "plate";
                    right: "right";
                }> & z.core.$partial, z.ZodArray<z.ZodString>>>;
                boxes: z.ZodRecord<z.ZodString, z.ZodObject<{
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
                fields: z.ZodOptional<z.ZodObject<{
                    mark: z.ZodOptional<z.ZodObject<{
                        w: z.ZodNumber;
                        h: z.ZodNumber;
                    }, z.core.$strict>>;
                    measure: z.ZodOptional<z.ZodNumber>;
                    picture: z.ZodOptional<z.ZodLazy<z.ZodObject<{
                        asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
                        fit: z.ZodLiteral<"cover">;
                        position: z.ZodOptional<z.ZodEnum<{
                            bottom: "bottom";
                            center: "center";
                            top: "top";
                        }>>;
                    }, z.core.$strict>>>;
                    plate: z.ZodOptional<z.ZodObject<{
                        side: z.ZodEnum<{
                            "lower-left": "lower-left";
                            "lower-right": "lower-right";
                            "upper-left": "upper-left";
                        }>;
                        maxWidth: z.ZodLiteral<560 | 720 | 740>;
                    }, z.core.$strict>>;
                    sectionId: z.ZodOptional<z.ZodString>;
                    template: z.ZodOptional<z.ZodEnum<{
                        "big-number": "big-number";
                        blank: "blank";
                        board: "board";
                        closing: "closing";
                        cols: "cols";
                        details: "details";
                        figure: "figure";
                        matrix: "matrix";
                        mood: "mood";
                        "one-column": "one-column";
                        opener: "opener";
                        pair: "pair";
                        plain: "plain";
                        rows: "rows";
                        "section-description": "section-description";
                        split: "split";
                        statement: "statement";
                        "subtitle-body": "subtitle-body";
                        table: "table";
                        tiles: "tiles";
                        title: "title";
                        "title-only": "title-only";
                    }>>;
                    autofit: z.ZodOptional<z.ZodArray<z.ZodString>>;
                }, z.core.$strict>>;
            }, z.core.$strict>>;
            effects: z.ZodOptional<z.ZodArray<z.ZodObject<{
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
            }, z.core.$strict>>>;
            transition: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
            advance: z.ZodOptional<z.ZodObject<{
                afterMs: z.ZodNumber;
            }, z.core.$strict>>;
            ext: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodUnknown>>;
            kind: z.ZodLiteral<"statement">;
            big: z.ZodString;
            measure: z.ZodOptional<z.ZodNumber>;
            typography: z.ZodOptional<z.ZodObject<{
                big: z.ZodOptional<z.ZodObject<{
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
            }, z.core.$strict>>;
        }, z.core.$strict>], "kind">;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"block.insert">;
        slideId: z.ZodString;
        slot: z.ZodEnum<{
            body: "body";
            head: "head";
            headLeft: "headLeft";
            headRight: "headRight";
            left: "left";
            main: "main";
            plate: "plate";
            right: "right";
        }>;
        after: z.ZodOptional<z.ZodString>;
        block: z.ZodType<import("./blocks.ts").Block, unknown, z.core.$ZodTypeInternals<import("./blocks.ts").Block, unknown>>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"block.remove">;
        slideId: z.ZodString;
        blockId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"block.move">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        slot: z.ZodEnum<{
            body: "body";
            head: "head";
            headLeft: "headLeft";
            headRight: "headRight";
            left: "left";
            main: "main";
            plate: "plate";
            right: "right";
        }>;
        after: z.ZodOptional<z.ZodString>;
        z: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"block.set">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        value: z.ZodOptional<z.ZodUnknown>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"text.replace">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        text: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"text.splice">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        at: z.ZodNumber;
        remove: z.ZodNumber;
        insert: z.ZodString;
        flags: z.ZodOptional<z.ZodObject<{
            i: z.ZodOptional<z.ZodLiteral<true>>;
            u: z.ZodOptional<z.ZodLiteral<true>>;
            s: z.ZodOptional<z.ZodLiteral<true>>;
            sup: z.ZodOptional<z.ZodLiteral<true>>;
            sub: z.ZodOptional<z.ZodLiteral<true>>;
            color: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
            }>, z.ZodTemplateLiteral<`#${string}`>]>>;
            hl: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
            }>, z.ZodTemplateLiteral<`#${string}`>]>>;
            size: z.ZodOptional<z.ZodNumber>;
            b: z.ZodOptional<z.ZodLiteral<true>>;
            link: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"text.mark">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        edit: z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"marks">;
            set: z.ZodOptional<z.ZodObject<{
                i: z.ZodOptional<z.ZodLiteral<true>>;
                u: z.ZodOptional<z.ZodLiteral<true>>;
                s: z.ZodOptional<z.ZodLiteral<true>>;
                sup: z.ZodOptional<z.ZodLiteral<true>>;
                sub: z.ZodOptional<z.ZodLiteral<true>>;
                color: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
                }>, z.ZodTemplateLiteral<`#${string}`>]>>;
                hl: z.ZodOptional<z.ZodUnion<readonly [z.ZodEnum<{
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
                }>, z.ZodTemplateLiteral<`#${string}`>]>>;
                size: z.ZodOptional<z.ZodNumber>;
                b: z.ZodOptional<z.ZodLiteral<true>>;
                link: z.ZodOptional<z.ZodString>;
            }, z.core.$strict>>;
            clear: z.ZodOptional<z.ZodArray<z.ZodEnum<{
                b: "b";
                color: "color";
                hl: "hl";
                i: "i";
                link: "link";
                s: "s";
                size: "size";
                sub: "sub";
                sup: "sup";
                u: "u";
            }>>>;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"case">;
            mode: z.ZodEnum<{
                lower: "lower";
                title: "title";
                upper: "upper";
            }>;
        }, z.core.$strict>], "kind">;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"section.set">;
        sections: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            name: z.ZodString;
            slideIds: z.ZodArray<z.ZodString>;
        }, z.core.$strict>>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"asset.set">;
        asset: z.ZodObject<{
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
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"asset.remove">;
        assetId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"deck.set">;
        path: z.ZodString;
        value: z.ZodOptional<z.ZodUnknown>;
    }, z.core.$strict>, z.ZodObject<{
        op: z.ZodLiteral<"version.restore">;
        n: z.ZodNumber;
    }, z.core.$strict>], "op">>>;
    source: z.ZodUnion<readonly [z.ZodLiteral<"lint">, z.ZodLiteral<"skeptic">, z.ZodTemplateLiteral<`judge:${string}`>]>;
}, z.core.$strict>;
/** The known-findings.json baseline: the severity 3 findings the deck actually has (MILESTONES M1). */
export type KnownFinding = {
    rule: RuleId;
    slideId: SlideId;
    blockId?: BlockId;
    reason: string;
};
export declare const knownFindingSchema: z.ZodObject<{
    rule: z.ZodEnum<{
        "asset/credit-on-plate": "asset/credit-on-plate";
        "asset/license-missing": "asset/license-missing";
        "asset/stretched": "asset/stretched";
        "asset/twin-or-border": "asset/twin-or-border";
        "chart/size": "chart/size";
        "color/off-palette": "color/off-palette";
        "color/semantic-icons-only": "color/semantic-icons-only";
        "color/tokens-only": "color/tokens-only";
        "contrast/both-themes": "contrast/both-themes";
        "copy/contrast-pair": "copy/contrast-pair";
        "copy/empty-placeholder": "copy/empty-placeholder";
        "copy/full-sentence-caption": "copy/full-sentence-caption";
        "copy/heading-is-name": "copy/heading-is-name";
        "copy/heading-period": "copy/heading-period";
        "copy/metaphor-candidate": "copy/metaphor-candidate";
        "copy/no-em-dash": "copy/no-em-dash";
        "copy/no-exclamation": "copy/no-exclamation";
        "copy/no-eyebrow": "copy/no-eyebrow";
        "copy/sentence-case": "copy/sentence-case";
        "copy/token-first": "copy/token-first";
        "count/hard-coded": "count/hard-coded";
        "dia/fit-slot": "dia/fit-slot";
        "dia/half-pixel": "dia/half-pixel";
        "dia/label-clearance": "dia/label-clearance";
        "dia/stroke-grammar": "dia/stroke-grammar";
        "escape/html-block": "escape/html-block";
        "export/non-native": "export/non-native";
        "freeform/off-sheet": "freeform/off-sheet";
        "freeform/overlap": "freeform/overlap";
        "html/sanitize": "html/sanitize";
        "icon/known": "icon/known";
        "icon/placement": "icon/placement";
        "layout/columns-aligned": "layout/columns-aligned";
        "layout/empty-half": "layout/empty-half";
        "layout/freeform": "layout/freeform";
        "layout/pair-gaps": "layout/pair-gaps";
        "lines/law": "lines/law";
        "numbers/contradiction": "numbers/contradiction";
        "opener/sentence-lists-section": "opener/sentence-lists-section";
        "picture/blank-twin": "picture/blank-twin";
        "picture/mood-placement": "picture/mood-placement";
        "picture/plate-clear": "picture/plate-clear";
        "rows/key-snap": "rows/key-snap";
        "rows/two-lines": "rows/two-lines";
        "scales/marker-equals-value": "scales/marker-equals-value";
        "sheet/overflow": "sheet/overflow";
        "sheet/rail-touch": "sheet/rail-touch";
        "sheet/thumb-legible": "sheet/thumb-legible";
        "table/size": "table/size";
        "text/overflow": "text/overflow";
        "type/face": "type/face";
        "type/floor-15": "type/floor-15";
        "type/ladder": "type/ladder";
        "type/sizes-ladder": "type/sizes-ladder";
        "type/svg-label-min": "type/svg-label-min";
        "type/weight-cap": "type/weight-cap";
    }>;
    slideId: z.ZodString;
    blockId: z.ZodOptional<z.ZodString>;
    reason: z.ZodString;
}, z.core.$strict>;
/** A finding is known when a baseline row matches its rule, slide and (when given) block. */
export declare function isKnownFinding(finding: Finding, known: ReadonlyArray<KnownFinding>): boolean;
/** Deterministic finding id: rule, slide, block, path and theme, so re-runs produce the same ids. */
export declare function findingId(parts: Pick<Finding, 'rule' | 'slideId' | 'blockId' | 'path' | 'theme'>): string;
