import { z } from 'zod';
export type { AssetId, BlockId, SectionId, SlideId } from './slug.ts';
export { BLOCK_ID_PATTERN, SLUG_PATTERN, blockAddress, isSlug, parseBlockAddress, slugify, } from './slug.ts';
export declare const slugSchema: z.ZodString;
export declare const blockIdSchema: z.ZodString;
