export type SlideId = string;
export type BlockId = string;
export type AssetId = string;
export type SectionId = string;
/** Lower-case words joined by single hyphens: 'why-the-redesign', 'gt-brand'. */
export declare const SLUG_PATTERN: RegExp;
/** A block id is unique within its slide: 'h', 'p1', 'list', 'fig'. Hyphens are allowed. */
export declare const BLOCK_ID_PATTERN: RegExp;
export declare function isSlug(value: string): boolean;
/** Turns free text into a slug: 'The production site' becomes 'the-production-site'. */
export declare function slugify(value: string): string;
/** `slideId#blockId`, the block address used by the CLI and the findings (SPEC 4.3). */
export declare function blockAddress(slideId: SlideId, blockId: BlockId): string;
export declare function parseBlockAddress(address: string): {
    slideId: SlideId;
    blockId: BlockId;
};
