import { z } from 'zod';
import type { HexColor } from './color.ts';
import type { FontId } from './fonts.ts';
import type { AssetId } from './ids.ts';
/** The two appearances a kit names (deck.ts APPEARANCES, repeated so this module stays a leaf). */
export declare const KIT_APPEARANCES: readonly ['light', 'dark'];
export type KitAppearance = (typeof KIT_APPEARANCES)[number];
/**
 * The six colour roles in the panel's order (PRODUCT.md 4.1): Text, Background, Captions, Hints,
 * Primary, Accent. "Secondary text" and "Muted" are not words of the product.
 */
export declare const KIT_COLORS: readonly ['text', 'background', 'caption', 'hint', 'primary', 'accent'];
export type KitColor = (typeof KIT_COLORS)[number];
/** The sheet token each role redefines (packages/theme tokens.ts TOKEN_NAMES). */
export declare const KIT_COLOR_TOKENS: Readonly<Record<KitColor, string>>;
/** The role's name and its one line, the words the swatch tooltips and the panel rows read. */
export declare const KIT_COLOR_WORDS: Readonly<Record<KitColor, {
    name: string;
    line: string;
}>>;
/** Where a slot draws (question 8): one of the four corners, or hidden. */
export declare const SLOT_POSITIONS: readonly ['top-left', 'top-right', 'bottom-left', 'bottom-right', 'hidden'];
export type SlotPosition = (typeof SLOT_POSITIONS)[number];
/** The words of the Position select. */
export declare const SLOT_POSITION_LABELS: Readonly<Record<SlotPosition, string>>;
/**
 * The title slide's mark when the record names no position (docs/archive/rounds/POLISH.md item 49; audit-media
 * item 20): it draws in the flow above the heading (render slide.ts `titleMarkSlot`), which the
 * panel's select names by what is drawn instead of "Bottom left". The value is the select's
 * alone, never written to the record: picking it removes `positions.mark`.
 */
export declare const MARK_POSITION_FLOW = "flow";
export declare const MARK_POSITION_FLOW_LABEL = "Above the title";
/** The slide counter's three formats (PRODUCT.md 4.1, Slide numbers). */
export declare const COUNTER_FORMATS: readonly ['n / N', 'n', 'Slide n'];
export type CounterFormat = (typeof COUNTER_FORMATS)[number];
/** The kinds a logo slot takes: the deployment's default logo, nothing, or a picture asset. */
export declare const LOGO_KINDS: readonly ['default', 'none', 'picture'];
export type LogoKind = (typeof LOGO_KINDS)[number];
export type KitMark = {
    kind: LogoKind;
    assetId?: AssetId;
    box?: {
        w: number;
        h: number;
    };
};
export type KitFooter = {
    logo?: LogoKind;
    assetId?: AssetId;
    text?: string;
};
export type KitCounter = {
    show?: boolean;
    format?: CounterFormat;
    skipTitle?: boolean;
};
export type KitFrame = {
    rails?: boolean;
    rules?: boolean;
    crosses?: boolean;
};
export type KitFonts = {
    display?: FontId;
    text?: FontId;
};
export type KitPositions = {
    mark?: SlotPosition;
    footerLogo?: SlotPosition;
};
/**
 * The record (PRODUCT.md 4.1). `mark` is the title slide's logo slot, `footer` the frame band
 * (logo left, text centre), `counter` the frame band's right, `frame` the GT frame (all true when
 * absent), `positions` the corners of the two logo slots, `lexicon` the names that never translate
 * (4.7). `appearance` is the appearance a deck created from this deck or template opens in.
 */
export type BrandKit = {
    name?: string;
    appearance?: KitAppearance;
    colors?: {
        light?: Partial<Record<KitColor, HexColor>>;
        dark?: Partial<Record<KitColor, HexColor>>;
    };
    fonts?: KitFonts;
    mark?: KitMark;
    footer?: KitFooter;
    counter?: KitCounter;
    frame?: KitFrame;
    positions?: KitPositions;
    lexicon?: string[];
};
export declare const brandKitSchema: z.ZodObject<{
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
}, z.core.$strict>;
/** The pointer roots `brand.set` and `brand.reset` accept, the record's fields. */
export declare const BRAND_ROOTS: readonly ['name', 'appearance', 'colors', 'fonts', 'mark', 'footer', 'counter', 'frame', 'positions', 'lexicon'];
/** A JSON pointer under the record: `/colors/light/primary`, `/mark`, `/footer/text`. */
export declare const BRAND_POINTER: RegExp;
export declare function isBrandPointer(pointer: string): boolean;
/**
 * The deployment's default kit (PRODUCT.md 4.1, 4.3): what a deck without a record reads and
 * what Reset returns to. On a deployment without a default template the studio passes the blank
 * template's kit fields (`decks/templates/blank/template.json`); the logo is the GT mark unless the
 * default template carries a picture, whose URL per appearance the caller resolves.
 */
export type DefaultKit = {
    name: string;
    appearance: KitAppearance;
    /** the default logo as a picture; the GT mark when absent */
    logo?: {
        light: string;
        dark: string;
        size: [number, number];
    };
};
/** The appearance a new deck opens in when no kit names one (PRODUCT.md section 1's decision). */
export declare const DEFAULT_APPEARANCE: KitAppearance;
/** The default kit of a deployment that names none: the blank template's words are the studio's to pass. */
export declare const FALLBACK_DEFAULT_KIT: DefaultKit;
/** The nine themes of the library in the picker's order; every one is Inter. */
export declare const THEME_IDS: readonly ['simple', 'general-translation', 'swiss', 'mint', 'coral', 'night', 'slate', 'sand', 'signal'];
export type ThemeId = (typeof THEME_IDS)[number];
/**
 * The General Translation theme's stored id before the design round. The reader accepts it as
 * the General Translation theme; validateDeck maps it once (docs/DESIGN.md 7.9), and a write of it
 * through `deck.set /theme` stores `general-translation`.
 */
export declare const LEGACY_THEME_ID = "gt-ink-paper";
/** Every value `deck.theme` takes on input: the nine ids and the legacy one. */
export declare const STORED_THEME_IDS: readonly ["simple", "general-translation", "swiss", "mint", "coral", "night", "slate", "sand", "signal", "gt-ink-paper"];
export type StoredThemeId = (typeof STORED_THEME_IDS)[number];
/** The General Translation theme: the brand deck's sheet, mark, wordmark, frame and materials. */
export declare const GT_THEME_ID = "general-translation";
/** The theme of a new presentation and of Blank (docs/DESIGN.md 7.3). */
export declare const DEFAULT_THEME_ID = "simple";
/** True for one of the nine ids. */
export declare function isThemeId(value: unknown): value is ThemeId;
/** The theme a stored id names: the legacy id is General Translation; anything unknown too. */
export declare function themeIdOf(stored: string | undefined): ThemeId;
/** The parts of the frame a theme draws when the kit names no frame toggle. */
export type ThemeFrame = {
    rails: boolean;
    top: boolean;
    bottom: boolean;
    crosses: boolean;
};
/** What a theme draws where the deck's kit is silent (docs/DESIGN.md 7.2, 7.5). */
export type ThemeFacts = {
    /** the appearance a deck that never chose one draws in */
    appearance: KitAppearance;
    /** the slide counter of a deck whose kit and `defaults.counter` say nothing */
    counter: {
        show: boolean;
        format: CounterFormat;
    };
    /** the theme's logo: the GT mark above the title and the GT wordmark in the band */
    logo: boolean;
    frame: ThemeFrame;
    /** the four GT materials Section header, Caption and Closing take */
    pictures: boolean;
    /**
     * the catalog faces the theme sets its headings and its text in where the kit names no font
     * role (Kevin, 2026-11-01: "our themes suck make them look a lot better"); the font loader
     * reads them here so a deck in the theme fetches its faces
     */
    fonts: {
        display: FontId;
        text: FontId;
    };
};
/** The table; the theme package's records read their structure from it. */
export declare const THEME_FACTS: Readonly<Record<ThemeId, ThemeFacts>>;
/** The facts of a deck's stored theme id. */
export declare function themeFactsOf(stored: string | undefined): ThemeFacts;
/**
 * The frame a deck draws: each kit toggle where the kit names it (`rules` covers the top and the
 * bottom rule together), else the theme's part.
 */
export declare function frameOf(theme: string | undefined, kit: BrandKit | undefined): ThemeFrame;
/** The kit of a template record, read into a default kit; the fallback's fields where the record is silent. */
export declare function defaultKitOf(kit: Pick<BrandKit, 'name' | 'appearance'> | undefined, logo?: DefaultKit['logo']): DefaultKit;
/** The manifest fields a brand write reads; the whole deck satisfies it. */
export type BrandHost = {
    brand?: BrandKit;
};
/** One `deck.set` mutation; the mutation type lives in mutations.ts, which imports deck.ts, so the shape is repeated here. */
export type BrandMutation = {
    op: 'deck.set';
    path: string;
    value?: unknown;
};
/**
 * One `deck.set` for a value at a pointer under `/brand`: written at the shallowest ancestor the
 * deck lacks (creating the record when it is absent), so the inverse the reducer records removes
 * exactly what the write made and Cmd+Z takes one field back; an absent value removes the field.
 * The pointer is the record relative one (`/colors/light/primary`).
 */
export declare function brandWriteMutation(deck: BrandHost, pointer: string, value: unknown): BrandMutation;
/**
 * The mutations of `brand.reset`: the whole record removed when no pointer is given (the deck
 * reads the deployment's default kit), else one field removed; none when there is nothing to
 * remove, so a reset on a deck without a record writes no revision.
 */
export declare function brandResetMutations(deck: BrandHost, pointer?: string): BrandMutation[];
/** The record after a write, on a clone, for the validator to read before the commit. */
export declare function brandAfter(deck: BrandHost, mutation: BrandMutation): BrandKit | undefined;
/** The record parsed, or the first issue as a sentence for the refusal. */
export declare function checkBrandKit(kit: unknown): {
    kit: BrandKit;
} | {
    refused: string;
};
/** The history label of one brand write: "Brand kit: Primary", "Brand kit: Logo", the words Version history lists. */
export declare function brandWriteLabel(pointer: string): string;
/** The families the kit's two roles name, in role order, for the used family lists. */
export declare function kitFontIds(kit: BrandKit | undefined): FontId[];
