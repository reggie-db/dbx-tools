import { z } from 'zod';
import type { Asset } from './assets.ts';
import type { Block } from './blocks.ts';
import type { BrandKit, CounterFormat, StoredThemeId, ThemeId } from './brand.ts';
import type { Color } from './color.ts';
import type { AssetId, SectionId, SlideId } from './ids.ts';
import type { Position } from './position.ts';
import type { Text } from './text.ts';
import type { Typography } from './typography.ts';
import type { Advance, Effect, Transition } from './motion.ts';
export declare const SCHEMA_VERSION = 1;
/**
 * The minor this release writes (RELIABILITY-19, hardening HR-O#5). A release that adds a field
 * raises it and stamps `schemaMinor` on the files it writes; a release reads a file of a higher
 * minor by keeping the fields it does not know and writing them back unchanged
 * (migrations.ts `parseTolerant`), so a rollback past an additive release still opens and saves
 * every deck. A field that is renamed or removed raises SCHEMA_VERSION instead, with a migration.
 * Minor 0 is never written: a file without the field is minor 0. Minor 1 is the HtmlLayer field
 * (`deck.html`, `slide.html`; docs/html-layers.md): applyWrite stamps it on the files that hold
 * one (reduce.ts stampMinor).
 */
export declare const SCHEMA_MINOR = 1;
/** The appearance a new deck opens in when the deployment's kit is silent (docs/archive/rounds/PRODUCT.md section 1, question 1): one line to flip. */
export { DEFAULT_APPEARANCE } from './brand.ts';
/**
 * The values `deck.theme` takes on input (docs/DESIGN.md 7.2, 7.9): the library's nine ids
 * (brand.ts THEME_IDS) and the legacy `gt-ink-paper`, which every reader takes as General
 * Translation (`deckTheme`).
 */
export declare const THEMES: readonly ["simple", "general-translation", "swiss", "mint", "coral", "night", "slate", "sand", "signal", "gt-ink-paper"];
export type { StoredThemeId, ThemeId } from './brand.ts';
export { THEME_IDS } from './brand.ts';
/**
 * The layout ids of the layout list (gslides-parity SPEC 5.2): Google's eleven names first, in
 * Google's order, then the GT layouts. The entries themselves live in layouts.ts, which re-exports
 * this list; it is declared here because `SlideBase.template` names one of them and layouts.ts
 * imports this module.
 */
export declare const LAYOUT_IDS: readonly ['title', 'opener', 'split', 'cols', 'title-only', 'one-column', 'statement', 'section-description', 'mood', 'big-number', 'blank', 'subtitle-body', 'rows', 'plain', 'table', 'figure', 'pair', 'tiles', 'details', 'board', 'matrix', 'closing'];
export type LayoutId = (typeof LAYOUT_IDS)[number];
/** The Themes panel's choice (gslides-parity SPEC 7.2.3); dark when absent. */
export declare const APPEARANCES: readonly ['light', 'dark'];
export type Appearance = (typeof APPEARANCES)[number];
/** Slide numbers (gslides-parity SPEC 7.2.4): on when absent. */
export declare const COUNTER_MODES: readonly ['on', 'off', 'skip-title'];
export type CounterMode = (typeof COUNTER_MODES)[number];
/**
 * Playback (the shader design 3.1, named for every live block as the HTML slides design 2.2 names
 * it): whether the live blocks of a slide move in the show and the viewer, or hold their stills.
 * Play when absent.
 */
export declare const PLAY_MODES: readonly ['play', 'hold'];
export type PlayMode = (typeof PLAY_MODES)[number];
/** An opener, if present, is first and has kind 'opener'. */
export type Section = {
    id: SectionId;
    name: string;
    slideIds: SlideId[];
};
export type Deck = {
    schemaVersion: 1;
    /** the minor of the release that wrote the file, when above 0 (SCHEMA_MINOR) */
    schemaMinor?: number;
    /** slug, stable: 'gt-brand' */
    id: string;
    title: string;
    theme: StoredThemeId;
    sections: Section[];
    assets: Record<AssetId, Asset>;
    defaults?: {
        notes?: string;
        /** the theme appearance every surface defaults to; the theme's default when absent (docs/DESIGN.md 7.3) */
        appearance?: Appearance;
        /** the frame's slide counter; on when absent (gslides-parity SPEC 7.2.4) */
        counter?: CounterMode;
        /** the background every slide without its own takes; what Add to theme writes (gslides-parity SPEC-2 2.6.2) */
        background?: SlideBackground;
        /** the transition every slide without its own takes (motion.ts); today's 120 ms fade and rise when absent */
        transition?: Transition;
        /** the timed advance every slide without its own takes (motion.ts); a click advances when absent */
        advance?: Advance;
        /** whether the live blocks move in the show and the viewer; play when absent (Slide > Playback > Apply) */
        play?: PlayMode;
    };
    /**
     * The deck's guides (gslides-parity SPEC-2 2.10): vertical lines at the x values and horizontal
     * lines at the y values, in sheet pixels, the same on every slide; the editor overlay draws them
     * and the snap reads them; never in a thumbnail, the presentation or a download. Sorted, no
     * duplicates, inside the sheet.
     */
    guides?: DeckGuides;
    /**
     * The brand kit (docs/archive/rounds/PRODUCT.md 4.1): the six colour roles, the two faces, the logo and footer
     * slots, the counter, the frame toggles and the words that never translate, every field optional
     * with a defined meaning when absent. Written by `brand.set` and `brand.reset` alone (the
     * `deck.set` action's pointer regex stays closed to it); a deck without a record reads the
     * deployment's default kit, so nothing changes on a deck that carries none.
     */
    brand?: BrandKit;
    /** The HTML and CSS every slide carries (HtmlLayer), written by `deck.setHtml` alone. */
    html?: HtmlLayer;
    /** increments on every committed write */
    revision: number;
    createdAt: string;
    updatedAt: string;
    /**
     * Set when the deck is in the trash (gslides-parity SPEC 7.2.5): hidden from deck.list, /decks
     * and /new until deck.restore clears it or deck.remove deletes the folder. Written by deck.trash
     * at the store level, never through deck.set.
     */
    trashedAt?: string;
};
export type SlideBase = {
    /** on every slide file so one slide can be read, validated and migrated alone */
    schemaVersion: 1;
    /** the minor of the release that wrote the file, when above 0 (SCHEMA_MINOR) */
    schemaMinor?: number;
    id: SlideId;
    /** overrides the derived title (first heading, big or plate title) */
    title?: string;
    /** speaker notes; the only place notes live */
    notes?: string;
    tags?: string[];
    /**
     * Skip slide (gslides-parity SPEC 7.2.1): present mode, the view route, the standalone build,
     * print, thumbnails' play list, PDF and PPTX omit the slide unless asked; the filmstrip dims it.
     */
    skip?: true;
    /**
     * Slide numbers > Apply to selected (gslides-parity SPEC 7.2.4; docs/archive/rounds/RETURN.md section 5
     * `slides.numbers.apply`): this slide's number on or off whatever the deck's counter mode says;
     * absent, the slide follows the deck.
     */
    counter?: 'on' | 'off';
    /** Slide > Playback > Apply to selected: this slide's live blocks play or hold whatever the deck says; absent, the slide follows the deck. */
    play?: PlayMode;
    /** The layout the slide was made from (gslides-parity SPEC 7.2.2); absent on every stored slide until New slide or Apply layout runs. */
    template?: LayoutId;
    /**
     * The slide's own background colour (gslides-parity SPEC-2 2.6.1, 0.74): a fill under the
     * layout on every slide kind. Absent, the deck default applies. A background picture is not a
     * field: it is a `picture` object at the bottom of the canvas stack (SPEC-2 2.6.4).
     */
    background?: SlideBackground;
    /** This slide's own HTML and CSS (HtmlLayer) over the deck's, written by `slide.setHtml`. */
    html?: HtmlLayer;
    /**
     * The conversion record of a canvas slide (gslides-parity SPEC-2 1.2, 0.99): the kind, the
     * layout, the slot membership, the boxes and the kind's fields the slide had before its first
     * canvas manipulation converted it to the freeform layout, so `fromCanvas` restores the kind
     * while nothing moved and Apply layout re-flows. A first class field, never an `ext` key, so the
     * validator's `ext` issue does not fire on a converted slide.
     */
    grammar?: GrammarRecord;
    /**
     * The slide's effects in play order (motion.ts, the slide clock): enter, emphasis and exit
     * effects on its blocks, each starting on a click, with the previous effect or after it. Every
     * still surface draws the authored state, every block in place.
     */
    effects?: Effect[];
    /** The transition into the slide; the deck's when absent (motion.ts). */
    transition?: Transition;
    /** Leave the slide this long after its last step ends; the deck's when absent (motion.ts). */
    advance?: Advance;
    ext?: Record<string, unknown>;
};
/** A slide or deck background: a palette colour (SPEC-2 2.6.1, 0.74). */
export type SlideBackground = {
    color: Color;
};
/**
 * HTML and CSS under the hood of one slide (`slide.html`) or of every slide (`deck.html`)
 * (Kevin, 2026-10-18: "shared slide html/css + per slide html and css"; docs/html-layers.md).
 * Slides already render as HTML; this adds to that render. `css` styles the slide: it is scoped to
 * every slide of the deck or to the one slide, so it restyles the theme's own blocks and the
 * markup alike, after the CSS tokenizer of an html block. `markup` is a layer the size of the
 * sheet, sanitized as an html block's markup is, drawn under the slide's own blocks or over them
 * (`layer`, under when absent), and it never takes a pointer. An empty object draws nothing.
 */
export type HtmlLayer = {
    css?: string;
    markup?: string;
    layer?: 'under' | 'over';
};
/** The deck's guide lines in sheet pixels (SPEC-2 2.10). */
export type DeckGuides = {
    x: number[];
    y: number[];
};
/**
 * What a slide was before it became a canvas (SPEC-2 1.2): the round one `GrammarRecord` of the
 * viewer's Freeform module, moved here and extended with the kind and the kind's fields.
 * `layout` and `slots` describe a content source; `fields` carries a fixed kind's `mark`,
 * `measure`, `picture`, `plate` side and width, and `sectionId`; `boxes` is the `pos` every object
 * received at the conversion, by id, so the switch back is lossless while nothing moved.
 */
export type GrammarRecord = {
    kind: SlideKind;
    layout?: Layout;
    /** slot name (or `plate`) to block ids, in slot order */
    slots?: Partial<Record<SlotName | 'plate', string[]>>;
    /** the box each object got at the conversion, by id */
    boxes: Record<string, Position>;
    fields?: {
        mark?: {
            w: number;
            h: number;
        };
        measure?: number;
        picture?: Picture;
        plate?: {
            side: PlateSide;
            maxWidth: 740 | 560 | 720;
        };
        sectionId?: SectionId;
        /** the `template` the source carried, when it carried one, so the restore is byte for byte */
        template?: LayoutId;
        /** the ids the conversion wrote `autofit: 'shrink'` on, so the restore removes it again */
        autofit?: string[];
    };
};
export type SlotName = 'main' | 'head' | 'headLeft' | 'headRight' | 'body' | 'left' | 'right';
export declare const SLOT_NAMES: readonly ['main', 'head', 'headLeft', 'headRight', 'body', 'left', 'right'];
export type ColsRatio = '5/7' | '4/8' | '1/1' | {
    left: number;
} | {
    right: number;
};
export type Layout = 
/** slots: left, right */
{
    type: 'cols';
    ratio: ColsRatio;
    gap?: 72 | 56 | 48;
    align?: 'start' | 'center';
}
/** slots: head (or headLeft, headRight), body */
 | {
    type: 'split';
    gap?: 56 | 44 | 40 | 36 | 32 | 26;
    /**
     * `align: 'baseline'` aligns the two head columns on the first baseline where the other
     * head grids align at start (slide 21; import report, deviation 3 from SPEC 4.2).
     */
    head?: 'single' | {
        cols: '5/7' | '4/8';
        align?: 'start' | 'baseline';
    };
    body?: {
        align: 'start' | 'center' | 'end';
    };
}
/** slot: main */
 | {
    type: 'center';
}
/** slot: main */
 | {
    type: 'left-mid';
}
/** slot: main */
 | {
    type: 'stack';
    gap?: number;
}
/**
 * slot: main. Every top-level block carries `pos`, its box on the sheet, and the renderer places
 * it absolutely (Kevin, 2026-09-11, over the no-coordinates rule of SPEC 1 and 6.4; docs/freeform.md).
 * A pure-grammar deck learns of it through the layout/freeform lint at severity 1.
 */
 | {
    type: 'freeform';
};
export type LayoutType = Layout['type'];
export type Picture = {
    asset: AssetId;
    fit: 'cover';
    position?: 'center' | 'top' | 'bottom';
};
export type PlateSide = 'lower-left' | 'lower-right' | 'upper-left';
export type Plate = {
    side: PlateSide;
    maxWidth: 740 | 560 | 720;
    blocks: Block[];
};
/** Slots present depend on the layout; a content slide lists only the slots it fills. */
export type ContentSlide = SlideBase & {
    kind: 'content';
    layout: Layout;
    slots: Partial<Record<SlotName, Block[]>>;
};
/** side lower-left, 740 */
export type OpenerSlide = SlideBase & {
    kind: 'opener';
    sectionId: SectionId;
    picture: Picture;
    plate: Plate;
};
/** side lower-right, 560 */
export type MoodSlide = SlideBase & {
    kind: 'mood';
    picture: Picture;
    plate: Plate;
};
/** upper-left, 720 */
export type ClosingSlide = SlideBase & {
    kind: 'closing';
    picture: Picture;
    plate: Plate;
    mark?: {
        w: number;
        h: number;
    };
};
/**
 * The typography a fixed kind's text field carries of its own (the field fonts hotfix,
 * build/field-fonts.md 2): the block record (`Typography`, the shape every block's `typography`
 * uses) keyed by the field's id, so the toolbar's Font dropdown writes `slide.set
 * /typography/<field>` the way it writes `block.set /typography` on a block. An absent map or
 * field means the kit's face for the field's role, as before the hotfix, so every stored deck
 * validates and renders byte for byte.
 */
export type TitleFieldTypography = {
    heading?: Typography;
    lead?: Typography;
};
export type StatementFieldTypography = {
    big?: Typography;
};
export type TitleSlide = SlideBase & {
    kind: 'title';
    mark: {
        w: number;
        h: number;
    };
    heading: Text;
    lead: Text;
    typography?: TitleFieldTypography;
};
/** measure in ch */
export type StatementSlide = SlideBase & {
    kind: 'statement';
    big: Text;
    measure?: number;
    typography?: StatementFieldTypography;
};
export type Slide = ContentSlide | OpenerSlide | MoodSlide | ClosingSlide | TitleSlide | StatementSlide;
export type SlideKind = Slide['kind'];
export declare const SLIDE_KINDS: readonly ['content', 'opener', 'mood', 'closing', 'title', 'statement'];
/** The manifest and its slides together, the unit the validator, the reducer and the diff work on. */
export type DeckDocument = {
    deck: Deck;
    slides: Record<SlideId, Slide>;
};
export declare const slideBackgroundSchema: z.ZodObject<{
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
}, z.core.$strict>;
/** Where an HtmlLayer's markup draws: under the slide's own blocks or over them. */
export declare const HTML_LAYER_PLACES: readonly ['under', 'over'];
/** The longest `css` and `markup` an HtmlLayer stores, in UTF-16 code units. */
export declare const HTML_LAYER_CSS_MAX = 65536;
export declare const HTML_LAYER_MARKUP_MAX = 262144;
/**
 * An HtmlLayer as a file stores it. The CSS passes `safeStyleText` at the boundary, as an html
 * block's does, so no text can close the style element it renders into; the markup is sanitized
 * by the actions that write it and again by every render (docs/html-layers.md 3).
 */
export declare const htmlLayerSchema: z.ZodObject<{
    css: z.ZodOptional<z.ZodString>;
    markup: z.ZodOptional<z.ZodString>;
    layer: z.ZodOptional<z.ZodEnum<{
        over: "over";
        under: "under";
    }>>;
}, z.core.$strict>;
export declare const deckGuidesSchema: z.ZodObject<{
    x: z.ZodArray<z.ZodNumber>;
    y: z.ZodArray<z.ZodNumber>;
}, z.core.$strict>;
export declare const sectionSchema: z.ZodObject<{
    id: z.ZodString;
    name: z.ZodString;
    slideIds: z.ZodArray<z.ZodString>;
}, z.core.$strict>;
export declare const colsRatioSchema: z.ZodUnion<readonly [z.ZodLiteral<"1/1" | "4/8" | "5/7">, z.ZodObject<{
    left: z.ZodNumber;
}, z.core.$strict>, z.ZodObject<{
    right: z.ZodNumber;
}, z.core.$strict>]>;
export declare const COLS_GAPS: readonly [72, 56, 48];
export declare const SPLIT_GAPS: readonly [56, 44, 40, 36, 32, 26];
export declare const layoutSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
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
export declare const pictureSchema: z.ZodObject<{
    asset: z.ZodUnion<readonly [z.ZodString, z.ZodLiteral<"">]>;
    fit: z.ZodLiteral<"cover">;
    position: z.ZodOptional<z.ZodEnum<{
        bottom: "bottom";
        center: "center";
        top: "top";
    }>>;
}, z.core.$strict>;
export declare const PLATE_SIDES: readonly ['lower-left', 'lower-right', 'upper-left'];
export declare const PLATE_WIDTHS: readonly [740, 560, 720];
export declare const plateSchema: z.ZodObject<{
    side: z.ZodEnum<{
        "lower-left": "lower-left";
        "lower-right": "lower-right";
        "upper-left": "upper-left";
    }>;
    maxWidth: z.ZodLiteral<560 | 720 | 740>;
    blocks: z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>;
}, z.core.$strict>;
export declare const grammarRecordSchema: z.ZodObject<{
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
}, z.core.$strict>;
/** `schemaMinor` as a file stores it: an integer above 0, absent on minor 0 (SCHEMA_MINOR). */
export declare const schemaMinorSchema: z.ZodOptional<z.ZodNumber>;
export declare const slotsSchema: z.ZodRecord<z.ZodEnum<{
    body: "body";
    head: "head";
    headLeft: "headLeft";
    headRight: "headRight";
    left: "left";
    main: "main";
    right: "right";
}> & z.core.$partial, z.ZodArray<z.ZodType<Block, unknown, z.core.$ZodTypeInternals<Block, unknown>>>>;
export declare const contentSlideSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const openerSlideSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const moodSlideSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const closingSlideSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const titleFieldTypographySchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const statementFieldTypographySchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const titleSlideSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const statementSlideSchema: z.ZodObject<{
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
}, z.core.$strict>;
export declare const slideSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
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
export declare const SLIDE_SCHEMAS: {
    readonly content: z.ZodObject<{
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
    }, z.core.$strict>;
    readonly opener: z.ZodObject<{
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
    }, z.core.$strict>;
    readonly mood: z.ZodObject<{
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
    }, z.core.$strict>;
    readonly closing: z.ZodObject<{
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
    }, z.core.$strict>;
    readonly title: z.ZodObject<{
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
    }, z.core.$strict>;
    readonly statement: z.ZodObject<{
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
    }, z.core.$strict>;
};
/** ISO 8601 with a time zone, the form Date.prototype.toISOString writes. */
export declare const isoDateSchema: z.ZodString;
export declare const deckSchema: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    schemaMinor: z.ZodOptional<z.ZodNumber>;
    id: z.ZodString;
    title: z.ZodString;
    theme: z.ZodEnum<{
        coral: "coral";
        "general-translation": "general-translation";
        "gt-ink-paper": "gt-ink-paper";
        mint: "mint";
        night: "night";
        sand: "sand";
        signal: "signal";
        simple: "simple";
        slate: "slate";
        swiss: "swiss";
    }>;
    sections: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        name: z.ZodString;
        slideIds: z.ZodArray<z.ZodString>;
    }, z.core.$strict>>;
    assets: z.ZodRecord<z.ZodString, z.ZodObject<{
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
    }, z.core.$strict>>;
    defaults: z.ZodOptional<z.ZodObject<{
        notes: z.ZodOptional<z.ZodString>;
        appearance: z.ZodOptional<z.ZodEnum<{
            dark: "dark";
            light: "light";
        }>>;
        counter: z.ZodOptional<z.ZodEnum<{
            off: "off";
            on: "on";
            "skip-title": "skip-title";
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
        play: z.ZodOptional<z.ZodEnum<{
            hold: "hold";
            play: "play";
        }>>;
    }, z.core.$strict>>;
    guides: z.ZodOptional<z.ZodObject<{
        x: z.ZodArray<z.ZodNumber>;
        y: z.ZodArray<z.ZodNumber>;
    }, z.core.$strict>>;
    brand: z.ZodOptional<z.ZodObject<{
        name: z.ZodOptional<z.ZodString>;
        appearance: z.ZodOptional<z.ZodEnum<{
            dark: "dark";
            light: "light";
        }>>;
        colors: z.ZodOptional<z.ZodObject<{
            light: z.ZodOptional<z.ZodObject<{
                text: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                background: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                caption: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                hint: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                primary: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                accent: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
            }, z.core.$strict>>;
            dark: z.ZodOptional<z.ZodObject<{
                text: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                background: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                caption: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                hint: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                primary: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
                accent: z.ZodOptional<z.ZodTemplateLiteral<`#${string}`>>;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        fonts: z.ZodOptional<z.ZodObject<{
            display: z.ZodOptional<z.ZodEnum<{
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
            text: z.ZodOptional<z.ZodEnum<{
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
        }, z.core.$strict>>;
        mark: z.ZodOptional<z.ZodObject<{
            kind: z.ZodEnum<{
                default: "default";
                none: "none";
                picture: "picture";
            }>;
            assetId: z.ZodOptional<z.ZodString>;
            box: z.ZodOptional<z.ZodObject<{
                w: z.ZodNumber;
                h: z.ZodNumber;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        footer: z.ZodOptional<z.ZodObject<{
            logo: z.ZodOptional<z.ZodEnum<{
                default: "default";
                none: "none";
                picture: "picture";
            }>>;
            assetId: z.ZodOptional<z.ZodString>;
            text: z.ZodOptional<z.ZodString>;
        }, z.core.$strict>>;
        counter: z.ZodOptional<z.ZodObject<{
            show: z.ZodOptional<z.ZodBoolean>;
            format: z.ZodOptional<z.ZodEnum<{
                "Slide n": "Slide n";
                n: "n";
                "n / N": "n / N";
            }>>;
            skipTitle: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strict>>;
        frame: z.ZodOptional<z.ZodObject<{
            rails: z.ZodOptional<z.ZodBoolean>;
            rules: z.ZodOptional<z.ZodBoolean>;
            crosses: z.ZodOptional<z.ZodBoolean>;
        }, z.core.$strict>>;
        positions: z.ZodOptional<z.ZodObject<{
            mark: z.ZodOptional<z.ZodEnum<{
                "bottom-left": "bottom-left";
                "bottom-right": "bottom-right";
                hidden: "hidden";
                "top-left": "top-left";
                "top-right": "top-right";
            }>>;
            footerLogo: z.ZodOptional<z.ZodEnum<{
                "bottom-left": "bottom-left";
                "bottom-right": "bottom-right";
                hidden: "hidden";
                "top-left": "top-left";
                "top-right": "top-right";
            }>>;
        }, z.core.$strict>>;
        lexicon: z.ZodOptional<z.ZodArray<z.ZodString>>;
    }, z.core.$strict>>;
    html: z.ZodOptional<z.ZodObject<{
        css: z.ZodOptional<z.ZodString>;
        markup: z.ZodOptional<z.ZodString>;
        layer: z.ZodOptional<z.ZodEnum<{
            over: "over";
            under: "under";
        }>>;
    }, z.core.$strict>>;
    revision: z.ZodNumber;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
    trashedAt: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
/**
 * The appearance a deck defaults to (gslides-parity SPEC 7.2.3): the Theme panel's choice, else
 * the kit's default appearance (docs/archive/rounds/PRODUCT.md 4.1, the appearance a deck created from a template
 * opens in), else the theme's default appearance (docs/DESIGN.md 7.3: Simple light, General
 * Translation dark). A deck stored before the design round that named none is written dark by
 * the theme migration (`migrateLegacyTheme`), the appearance it drew then.
 */
export declare function deckAppearance(deck: Pick<Deck, 'defaults' | 'brand' | 'theme'>): Appearance;
/** What `migrateLegacyTheme` did to a deck stored under the legacy theme id. */
export type ThemeMigration = {
    theme: ThemeId;
    appearance?: Appearance;
    dropped: string[];
    written: string[];
};
/**
 * The design round's theme migration (docs/DESIGN.md 7.9), run once by validateManifest on a deck
 * that still stores `gt-ink-paper`; null for any other deck, so it never runs twice. In place:
 * 1. a deck whose kit draws the GT title mark or the GT wordmark band (no kit, an empty kit, a
 *    kit silent about either slot, a picture logo) becomes General Translation;
 * 2. a deck whose kit turns both off (Blank's record and every deck made from it) becomes Simple:
 *    the kit fields equal to Simple's parts are dropped (`mark: none`, `footer.logo: none`,
 *    `counter.show: false`, a frame toggle at false), and a part the deck drew because its kit
 *    was silent (a frame toggle, the counter) is written on, so the deck draws what it drew;
 * 3. a deck without `defaults.appearance` gets the appearance it drew, written explicitly.
 */
export declare function migrateLegacyTheme(deck: Deck): ThemeMigration | null;
/**
 * The counter mode a deck defaults to (gslides-parity SPEC 7.2.4): the kit's Slide numbers
 * (docs/archive/rounds/PRODUCT.md 4.1: `show` and `skipTitle`) when the record names either, else the
 * `defaults.counter` the Slide numbers dialog wrote before the kit, else on.
 */
export declare function deckCounter(deck: Pick<Deck, 'brand' | 'defaults' | 'theme'>): CounterMode;
/**
 * The counter's format (docs/archive/rounds/PRODUCT.md 4.1): the kit's, else the theme's (`n / N`
 * in General Translation, today's `01 / 85`; `n` in Swiss, Night and Slate).
 */
export declare function deckCounterFormat(deck: Pick<Deck, 'brand' | 'theme'>): CounterFormat;
/**
 * Whether a slide's live blocks play or hold in the show and the viewer (the shader design 3.1,
 * renamed `play` by the HTML slides design 2.2): the slide's own word, else the deck's, else play.
 * The one reader; the viewer's live-plan.ts applies the person's settings over it, which can only
 * hold.
 */
export declare function slidePlay(deck: Pick<Deck, 'defaults'>, slide: Pick<SlideBase, 'play'> | undefined): PlayMode;
/** The deck's theme: the stored id, with the legacy `gt-ink-paper` read as General Translation. */
export declare function deckTheme(deck: Pick<Deck, 'theme'>): ThemeId;
/** True when the deck is in the trash. */
export declare function isTrashed(deck: Pick<Deck, 'trashedAt'>): boolean;
/** Slide ids in deck order without the skipped slides: what present mode, the view route, the standalone build, print, PDF and PPTX show unless asked (gslides-parity SPEC 7.2.1). */
export declare function unskippedSlideOrder(document: DeckDocument): SlideId[];
/** The slot names a layout fills (SPEC 4.2 comments on Layout). */
export declare function slotsForLayout(layout: Layout): SlotName[];
/** The layout with its defaults filled, the normalized form the validator stores (SPEC 4.4). */
export declare function normalizeLayout(layout: Layout): Layout;
/** Slide ids in deck order, flattened from the sections; n = index + 1 (AGENTS.md). */
export declare function slideOrder(deck: Deck): SlideId[];
export declare function sectionOfSlide(deck: Deck, slideId: SlideId): Section | undefined;
/** Where a top-level block lives: a content slot, or the plate of a picture kind. */
export type BlockPlace = SlotName | 'plate';
/**
 * The blocks of a slide with the slot each lives in: 'plate' for the full-picture kinds, in
 * document order. A canvas slide (gslides-parity SPEC-2 1.1) is a content slide on the freeform
 * layout, so its objects are the blocks of its `main` slot; there is no second list.
 */
export declare function slideBlocks(slide: Slide): {
    slot: BlockPlace;
    block: Block;
}[];
/** True for a canvas slide (SPEC-2 1.1): a content slide on the freeform layout. */
export declare function isCanvasSlide(slide: Slide): slide is ContentSlide & {
    layout: {
        type: 'freeform';
    };
};
/** The objects of a canvas slide (its top level blocks with `pos`), or none for any other slide. */
export declare function canvasObjects(slide: Slide): Block[];
/** The background a slide shows (SPEC-2 2.6): its own, else the deck default, else none. */
export declare function slideBackground(deck: Deck, slide: Slide): SlideBackground | undefined;
/** The longest title the sidebar and the sheet labels show before an ellipsis (tail:90-94). */
export declare const TITLE_MAX_CHARS = 72;
/**
 * The first h1 or h2 of an html escape block as plain text, or undefined when it has none. The
 * deck's viewer titles a slide from `h1, h2, .big` (tail:90-94), and an escape slide carries the
 * deck's own markup verbatim, so it is titled the same way. A conservative regex is enough here:
 * the first match wins the way querySelector does, inner tags are dropped and entities decoded.
 */
export declare function htmlBlockTitle(html: string): string | undefined;
/**
 * The title a slide derives from its content (SPEC 4.2): the heading of the title slide, the big
 * text of a statement, else the first heading block of the slots or the plate, looking inside
 * composite cells and html escapes (their first h1 or h2). Markup is removed and the result is
 * trimmed to TITLE_MAX_CHARS with an ellipsis the way the deck's viewer does it (tail:90-94).
 * Undefined when the slide has nothing to derive a title from.
 */
export declare function derivedSlideTitle(slide: Slide): string | undefined;
/**
 * The one slide title every surface shows (SPEC 4.2): the override, else the derived title, else
 * `Slide n` when the caller knows the slide number (the sidebar, the sheet labels, the deck's
 * viewer at tail:90-94) and the slide id when it does not (CLI rows, lint messages).
 */
export declare function slideTitle(slide: Slide, n?: number): string;
/** The catalog file beside `deck.json` in the external shape. */
export declare const ASSET_CATALOG_FILE = "assets.json";
/** The md5 of a catalog's bytes, lower case hex: what `assetCatalog` holds. */
export declare const assetCatalogDigestSchema: z.ZodString;
/**
 * The catalog digest a raw manifest names when it is in the external shape (no `assets`, an
 * `assetCatalog` of 32 hex characters), else null. A manifest that carries both is the inline
 * shape with a stray field, which validation reports.
 */
export declare function assetCatalogOf(raw: unknown): string | null;
/**
 * The inline manifest of an external one: `assetCatalog` replaced by the catalog `assets.json`
 * holds, in its place. A manifest already inline comes back as it is. The digest is not checked
 * here; the store compares the catalog's md5 with `assetCatalogOf` before it calls this.
 */
export declare function inlineAssetCatalog(raw: unknown, catalog: unknown): unknown;
/**
 * The external shape of a manifest: `assets` replaced in place by `assetCatalog`, the md5 of the
 * catalog's canonical bytes, which the caller computes (this package has no hash). The store
 * hashes it to prove a head written in that shape (blob-store.ts `manifestKeys`).
 */
export declare function externalManifestOf(deck: Deck, catalogDigest: string): Record<string, unknown>;
