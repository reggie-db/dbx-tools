import { z } from 'zod';
import type { Asset } from './assets.ts';
import type { Block } from './blocks.ts';
import type { Section, Slide, SlotName } from './deck.ts';
import type { AssetId, BlockId, SectionId, SlideId } from './ids.ts';
import type { CaseMode, RunFlagKey, RunFlags, Text } from './text.ts';
/** Where a block lives: a content slot, or the plate of a full-picture slide. */
export type BlockSlot = SlotName | 'plate';
export type Mutation = 
/** `after` absent inserts first in the section. */
{
    op: 'slide.insert';
    sectionId: SectionId;
    after?: SlideId;
    slide: Slide;
} | {
    op: 'slide.remove';
    slideId: SlideId;
} | {
    op: 'slide.move';
    slideId: SlideId;
    sectionId: SectionId;
    after?: SlideId;
}
/** JSON pointer into the slide; an absent value deletes the field. */
 | {
    op: 'slide.set';
    slideId: SlideId;
    path: string;
    value?: unknown;
}
/** what the source drawer's Apply emits */
 | {
    op: 'slide.replace';
    slideId: SlideId;
    slide: Slide;
}
/** `after` absent inserts first in the slot. */
 | {
    op: 'block.insert';
    slideId: SlideId;
    slot: BlockSlot;
    after?: BlockId;
    block: Block;
} | {
    op: 'block.remove';
    slideId: SlideId;
    blockId: BlockId;
}
/** `z` sets the stacking order of a positioned block on a freeform slide (docs/freeform.md). */
 | {
    op: 'block.move';
    slideId: SlideId;
    blockId: BlockId;
    slot: BlockSlot;
    after?: BlockId;
    z?: number;
}
/** JSON pointer into the block; an absent value deletes the field. */
 | {
    op: 'block.set';
    slideId: SlideId;
    blockId: BlockId;
    path: string;
    value?: unknown;
}
/**
 * Typing, coalesced; range is [start, end) in the markup string at `path`. Kept for every stored
 * record, the replay paths and the agents that still send it (gslides-parity SPEC-3 0.4); a whole
 * value write at admission. `blockId` may name a slide field (`slideFieldOf`) with `path` the
 * field's own pointer, as for `text.splice`.
 */
 | {
    op: 'text.replace';
    slideId: SlideId;
    blockId: BlockId;
    path: string;
    range: [number, number];
    text: Text;
}
/**
 * Typing on the multiplayer path (gslides-parity SPEC-3 3.1): `remove` plain characters at `at`
 * leave and `insert` lands in their place with the flags of the run it continues (the rule of
 * insertAt). Offsets are plain text offsets with one character per paragraph break, the system
 * plainLength, placeRuns, styleRange and the comment anchors use. A `\n` in `insert` is a
 * paragraph break in the four multiline pointers and refused elsewhere by the validator after the
 * write. `flags` pins the run flags of the inserted characters instead (the room client sends
 * the caret's run, so two clients converge on the flags whatever order the server admits
 * concurrent edits in; the transform splits a concurrent mark around a pinned insertion).
 * Transformed at admission; the inverse is a splice.
 *
 * The target is a block's Text, or a slide field (the sync round, docs/archive/rounds/SYNC.md 3.4): `blockId`
 * `heading` or `lead` on a title slide and `big` on a statement slide name the field, with
 * `path` the field's own pointer (`/heading`, `/lead`, `/big`; `slideFieldPath`). The three
 * fields travelled as `slide.set` of the whole value before, so two people typing into a cover
 * lost each other's words (audit-ordering item 1); as text runs they are transformed on both
 * sides like a block's text. The reducer resolves the target by the slide's kind
 * (`slideFieldOf`), so a content slide's block whose id happens to be `heading` is a block.
 */
 | {
    op: 'text.splice';
    slideId: SlideId;
    blockId: BlockId;
    path: string;
    at: number;
    remove: number;
    insert: string;
    flags?: RunFlags;
}
/**
 * Marks or a case change over a plain text range (gslides-parity SPEC-3 3.1): `marks` sets the
 * run flags of `set` and removes the keys of `clear` on every run of the range; `case` rewrites
 * the range's characters. Transformed as a range at admission; the inverse restores the previous
 * flags, or the previous characters for a case change.
 */
 | {
    op: 'text.mark';
    slideId: SlideId;
    blockId: BlockId;
    path: string;
    range: [number, number];
    edit: TextMarkEdit;
} | {
    op: 'section.set';
    sections: Section[];
} | {
    op: 'asset.set';
    asset: Asset;
} | {
    op: 'asset.remove';
    assetId: AssetId;
}
/** JSON pointer into the manifest; title, theme and defaults only (trashedAt is deck.trash's, gslides-parity SPEC 7.2.5) */
 | {
    op: 'deck.set';
    path: string;
    value?: unknown;
}
/** restore is a mutation, so it is undoable and visible */
 | {
    op: 'version.restore';
    n: number;
};
/** What text.mark carries: flags to set and clear, or a case mode (gslides-parity SPEC-3 3.1). */
export type TextMarkEdit = {
    kind: 'marks';
    set?: RunFlags;
    clear?: RunFlagKey[];
} | {
    kind: 'case';
    mode: CaseMode;
};
export type MutationOp = Mutation['op'];
/**
 * The slide fields a person types into that are not blocks (docs/archive/rounds/SYNC.md 3.4): the heading and
 * the lead of a title slide, the big text of a statement slide. A text op names one with
 * `blockId` the field and `path` the field's pointer.
 */
export declare const SLIDE_FIELD_IDS: readonly ['heading', 'lead', 'big'];
export type SlideFieldId = (typeof SLIDE_FIELD_IDS)[number];
/** The pointer a slide field's text op carries: `/heading`, `/lead` or `/big`. */
export declare function slideFieldPath(field: SlideFieldId): string;
/** True for the pointer of one of the three slide fields. */
export declare function isSlideFieldPath(path: string): path is `/${SlideFieldId}`;
/**
 * True for a `slide.set` pointer under the fields' typography map (`/typography` or
 * `/typography/<field>...`; deck.ts `TitleSlide.typography`, build/field-fonts.md 2): a write of
 * a field's face rewrites no Text, so the transform keeps a colleague's typing and the comment
 * anchors stay where they are.
 */
export declare function isFieldTypographyPath(path: string): boolean;
/**
 * The slide field a `blockId` names on a slide, by the slide's kind: `heading` and `lead` on a
 * title slide, `big` on a statement slide; null on any other slide, where the id is a block's
 * (a content slide may carry a block whose id is `heading`). The one rule the reducer, the
 * transform's callers and the client share (packages/viewer InlineText `isSlideField`).
 */
export declare function slideFieldOf(slide: {
    kind: string;
}, blockId: string): SlideFieldId | null;
export declare const MUTATION_OPS: readonly ["slide.insert", "slide.remove", "slide.move", "slide.set", "slide.replace", "block.insert", "block.remove", "block.move", "block.set", "text.replace", "text.splice", "text.mark", "section.set", "asset.set", "asset.remove", "deck.set", "version.restore"];
/** The two ops of the multiplayer text path, the ones the admission transforms (SPEC-3 3.4). */
export declare const TEXT_OPS: readonly ["text.splice", "text.mark"];
export type TextOp = Extract<Mutation, {
    op: (typeof TEXT_OPS)[number];
}>;
export type SpliceMutation = Extract<Mutation, {
    op: 'text.splice';
}>;
export type MarkMutation = Extract<Mutation, {
    op: 'text.mark';
}>;
/**
 * Who wrote something. CLI and MCP: --author agent:<runId>. `principalId` is the identity the
 * server derived from the session or the token record (gslides-parity SPEC-3 0.17: `anon_<uuid>`,
 * `usr_<id>` or `agent:<tokenId>`); absent on every record written before round three, which
 * renders by its label.
 */
export type Author = {
    kind: 'human' | 'agent';
    name: string;
    runId?: string;
    principalId?: string;
};
/**
 * Who first sent a write, so a record names its origin (docs/archive/rounds/SYNC.md 3.2, invariant 3): the
 * server issued client id of the tab and the op ids the write folded, in the order the client
 * posted them. The blob channel fills it from the POST's entries and the store carries it onto
 * the version record (`VersionRecord.origin`, packages/store), so a resend of the same op ids on
 * any instance is answered with the seq the first admission made and never committed twice, and
 * a tab acknowledges its own echo by id. Absent on a write made outside a room (the CLI, an
 * agent's strict write, a named version) and on every record written before the round.
 */
export type WriteOrigin = {
    clientId: string;
    opIds: string[];
};
export type Write = {
    baseRevision: number;
    author: Author;
    note?: string;
    mutations: Mutation[];
    /** the room client and op ids this write carries; the channel's, never a caller's (`WriteOrigin`) */
    origin?: WriteOrigin;
};
export type Version = {
    n: number;
    revision: number;
    author: Author;
    note: string;
    createdAt: string;
    mutations: Mutation[];
};
/** advisory in M3, enforced for agent writes in M4 */
export type Lease = {
    slideId: SlideId;
    holder: Author;
    until: string;
};
export declare const BLOCK_SLOTS: readonly ["main", "head", "headLeft", "headRight", "body", "left", "right", "plate"];
export declare const blockSlotSchema: z.ZodEnum<{
    body: "body";
    head: "head";
    headLeft: "headLeft";
    headRight: "headRight";
    left: "left";
    main: "main";
    plate: "plate";
    right: "right";
}>;
export declare const mutationSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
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
        }> & z.core.$partial, z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>>;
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
            blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
            blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
            blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
        }> & z.core.$partial, z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>>;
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
            blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
            blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
            blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
    block: z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>;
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
}, z.core.$strict>], "op">;
export declare const authorSchema: z.ZodObject<{
    kind: z.ZodEnum<{
        agent: "agent";
        human: "human";
    }>;
    name: z.ZodString;
    runId: z.ZodOptional<z.ZodString>;
    principalId: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
/**
 * A write's origin as a record stores it (`WriteOrigin`): the client id and at least one op id,
 * each bounded the way the room protocol bounds them. The store's tolerant record parser extends
 * `versionSchema` with this as an optional field (docs/archive/rounds/SYNC.md 3.2, deployment N tolerates it
 * before N plus 1 writes it); `writeSchema` below stays closed to it on purpose, since an agent's
 * `deck.write` never carries one.
 */
export declare const writeOriginSchema: z.ZodObject<{
    clientId: z.ZodString;
    opIds: z.ZodArray<z.ZodString>;
}, z.core.$strict>;
export declare const writeSchema: z.ZodObject<{
    baseRevision: z.ZodNumber;
    author: z.ZodObject<{
        kind: z.ZodEnum<{
            agent: "agent";
            human: "human";
        }>;
        name: z.ZodString;
        runId: z.ZodOptional<z.ZodString>;
        principalId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    note: z.ZodOptional<z.ZodString>;
    mutations: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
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
            }> & z.core.$partial, z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
            }> & z.core.$partial, z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
        block: z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>;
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
    }, z.core.$strict>], "op">>;
}, z.core.$strict>;
export declare const versionSchema: z.ZodObject<{
    n: z.ZodNumber;
    revision: z.ZodNumber;
    author: z.ZodObject<{
        kind: z.ZodEnum<{
            agent: "agent";
            human: "human";
        }>;
        name: z.ZodString;
        runId: z.ZodOptional<z.ZodString>;
        principalId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    note: z.ZodString;
    createdAt: z.ZodString;
    mutations: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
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
            }> & z.core.$partial, z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
            }> & z.core.$partial, z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
                blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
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
        block: z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>;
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
    }, z.core.$strict>], "op">>;
}, z.core.$strict>;
export declare const leaseSchema: z.ZodObject<{
    slideId: z.ZodString;
    holder: z.ZodObject<{
        kind: z.ZodEnum<{
            agent: "agent";
            human: "human";
        }>;
        name: z.ZodString;
        runId: z.ZodOptional<z.ZodString>;
        principalId: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>;
    until: z.ZodString;
}, z.core.$strict>;
/** Parses `--author` values: 'agent:<runId>' is an agent, anything else a human name. */
export declare function parseAuthor(value: string): Author;
