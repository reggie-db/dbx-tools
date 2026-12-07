import type { Asset } from './assets.ts';
import type { Deck, DeckDocument, Slide } from './deck.ts';
export declare const LIQUID_METAL_DIAMOND: Asset;
export declare const SITE_HOME: Asset;
export declare const MOOD_EARTH: Asset;
export declare const OPENER_PROTOTEMPLATE: Slide;
export declare const CONTENT_RULE: Slide;
export declare const THE_PRODUCTION_SITE: Slide;
export declare const TITLE: Slide;
export declare const THESIS: Slide;
export declare const MOOD_EARTH_SLIDE: Slide;
export declare const OPENER_BRAND: Slide;
/**
 * A freeform slide with one of every primitive (docs/freeform.md), outside the worked deck so the
 * counts the M2 acceptance asserts stay; `freeformDocument()` adds it to the worked deck's website
 * section for the tests of the renderer, the linter, the reducer and the CLI.
 */
export declare const FREEFORM_SLIDE: Slide;
export declare const WORKED_DECK: Deck;
export declare const WORKED_SLIDES: ReadonlyArray<Slide>;
/** A fresh deep copy of the worked deck as a document, so tests can mutate it freely. */
export declare function workedDocument(): DeckDocument;
/** The worked deck plus the freeform slide at the end of the website section, as a fresh copy. */
export declare function freeformDocument(): DeckDocument;
