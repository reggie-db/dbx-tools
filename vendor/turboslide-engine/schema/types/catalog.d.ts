import type { z } from 'zod';
import type { Block, BlockType } from './blocks.ts';
import type { LayoutType, PlateSide, SlideKind, SlotName } from './deck.ts';
import type { BlockId } from './ids.ts';
export type BlockGroup = 'text' | 'list' | 'figure' | 'diagram' | 'specimen' | 'mark' | 'primitive' | 'escape';
/** A pointer template relative to the block; `*` stands for any array index. */
export type PathTemplate = string;
export type BlockCatalogEntry = {
    type: BlockType;
    label: string;
    group: BlockGroup;
    /** One sentence in the grammar's terms. */
    doc: string;
    /** The deck class or slide it comes from. */
    source: string;
    /**
     * 'content' for the slots of a content slide (a canvas slide is one, gslides-parity SPEC-2 1.1),
     * 'plate' for a full-picture plate.
     */
    allowedIn: ReadonlyArray<'content' | 'plate'>;
    /** Fields in the four-rule markup (SPEC 4.2 "Text"). */
    textPaths: ReadonlyArray<PathTemplate>;
    /**
     * The Text fields that take paragraph breaks (multilineTextSchema, gslides-parity SPEC 7.4):
     * paragraph.text, text.text, box.text and the table cells; a subset of textPaths.
     */
    multilineTextPaths?: ReadonlyArray<PathTemplate>;
    /** Fields that hold an AssetId. */
    assetPaths: ReadonlyArray<PathTemplate>;
    /** Fields that hold an Icon. */
    iconPaths: ReadonlyArray<PathTemplate>;
    /** How the block leaves for PPTX and Slides in native mode (SPEC 8.6). */
    export: 'native' | 'raster' | 'mixed';
    /** The Zod object schema, for the inspector and the JSON Schema. */
    schema: z.ZodType;
    /** A valid instance with the given id, for the palette's insert. */
    make: (id: BlockId) => Block;
};
export declare const CATALOG: Readonly<Record<BlockType, BlockCatalogEntry>>;
export declare const BLOCK_GROUPS: ReadonlyArray<{
    id: BlockGroup;
    label: string;
}>;
export type SlideKindCatalogEntry = {
    kind: SlideKind;
    label: string;
    doc: string;
    source: string;
    /** For the full-picture kinds. */
    plate?: {
        side: PlateSide;
        maxWidth: 740 | 560 | 720;
        titleSize?: 44;
    };
    /** Text fields on the slide itself, outside blocks. */
    textPaths: ReadonlyArray<PathTemplate>;
    schema: z.ZodType;
};
export declare const SLIDE_KIND_CATALOG: Readonly<Record<SlideKind, SlideKindCatalogEntry>>;
export type LayoutCatalogEntry = {
    type: LayoutType;
    label: string;
    doc: string;
    source: string;
    slots: ReadonlyArray<SlotName>;
};
export declare const LAYOUT_CATALOG: Readonly<Record<LayoutType, LayoutCatalogEntry>>;
/** Expands a pointer template against a block: the template /items/STAR/key, with STAR the
 * array wildcard, lists one pointer per item. */
export declare function expandPaths(value: unknown, template: PathTemplate): string[];
/** Every Text pointer inside a block, in document order. */
export declare function blockTextPaths(block: Block): string[];
/** The Text pointers of a block that take paragraph breaks (gslides-parity SPEC 7.4). */
export declare function blockMultilinePaths(block: Block): string[];
/** True when the pointer inside the block is one of the four multiline pointers. */
export declare function isMultilinePath(block: Block, pointer: string): boolean;
/**
 * True when a block type's pointer takes paragraph breaks, judged from the type alone (no block
 * value). The title and statement slides render their text as pseudo blocks (`heading`, `lead`,
 * `big`; render/slide.ts) that are slide fields rather than blocks, so the editor resolves their
 * type through `blockTypeOf` and asks this; a title's lead is a `paragraph`, whose `/text` is
 * multiline, so Enter in the subtitle placeholder makes a line break rather than ending the
 * session (build-4/hotfix-4.md cause W4). Only templates without a wildcard can be judged by type;
 * the pseudo blocks' pointers are all plain `/text`.
 */
export declare function isMultilineType(type: string, pointer: string): boolean;
/** Every asset reference inside a block: pointer and the referenced id. */
export declare function blockAssetRefs(block: Block): {
    path: string;
    assetId: string;
}[];
