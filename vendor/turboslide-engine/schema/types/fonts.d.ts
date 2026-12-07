export declare const FONT_IDS: readonly ['inter', 'roboto', 'open-sans', 'lato', 'montserrat', 'poppins', 'source-sans-3', 'source-serif-4', 'merriweather', 'playfair-display', 'lora', 'pt-serif', 'libre-baskerville', 'eb-garamond', 'nunito', 'raleway', 'work-sans', 'dm-sans', 'space-grotesk', 'oswald', 'bebas-neue', 'roboto-mono', 'jetbrains-mono', 'ibm-plex-sans', 'ibm-plex-mono', 'fira-code', 'geist', 'geist-mono', 'instrument-sans', 'manrope', 'bricolage-grotesque', 'schibsted-grotesk', 'newsreader', 'fraunces'];
export type FontId = (typeof FONT_IDS)[number];
/** The face every theme uses when no `family` is written (A5 item 1). */
export declare const DEFAULT_FONT_ID: FontId;
/** Google's four Font menu categories (A5 item 2), the picker's section order. */
export declare const FONT_CATEGORIES: readonly ['sans', 'serif', 'display', 'mono'];
export type FontCategory = (typeof FONT_CATEGORIES)[number];
/** The two licences a catalog face may carry (A5 item 2); a face under another licence is not added. */
export declare const FONT_LICENCES: readonly ['OFL 1.1', 'Apache 2.0'];
export type FontLicence = (typeof FONT_LICENCES)[number];
export declare function isFontId(value: string): value is FontId;
