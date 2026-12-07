/** `css` with every markup opening `<` written as `\3c `; the same string when there is none. */
export declare function safeStyleText(css: string): string;
/** True when `css` holds no sequence that could close a style element or open markup. */
export declare function isSafeStyleText(css: string): boolean;
