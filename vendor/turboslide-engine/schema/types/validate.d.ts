import type { z } from 'zod';
import type { Block, BlockType } from './blocks.ts';
import type { Deck, DeckDocument, Slide, SlotName } from './deck.ts';
import type { Severity } from './findings.ts';
import type { SlideId } from './ids.ts';
export type IssueCode = 'not_object' | 'invalid' | 'missing' | 'unknown_field' | 'ext' | 'migrated'
/** a file of a newer major: this release cannot read it (RELIABILITY-19, hardening HR-O#5) */
 | 'upgrade_pending'
/** a field of a newer minor this release does not know, kept and written back as it was (HR-O#5) */
 | 'kept' | 'duplicate_id' | 'slot' | 'reference' | 'unlisted' | 'opener'
/** a freeform block without `pos`, or `pos` on a block outside a freeform slide's top level */
 | 'position'
/** a table over 20 by 20, or a row without one cell per column (gslides-parity SPEC 7.3) */
 | 'table_size'
/** a block link on a grammar text block, a slide link whose slide is not in the deck (SPEC 7.2.7, 7.2.8), or a run link outside https, http, mailto, tel and the slide link forms (SPEC-3 8.4) */
 | 'link'
/** a block dither over an asset that carries a two tone treatment and no continuous source (gslides-parity SPEC-3 10.1) */
 | 'dither'
/** a chart over 12 categories or 6 series, a ragged series, or a pie with several (gslides-parity SPEC-2 2.8.1) */
 | 'chart_size'
/** a connector attached to a block that is missing, unpositioned or a line, a site out of range, or an end off its site (SPEC-2 2.4.7) */
 | 'connect'
/** the deck's guides unsorted or repeated (SPEC-2 2.10) */
 | 'guides'
/** a split effect on a block without text, or over 400 units (the slide clock, motion.ts) */
 | 'motion';
export type Issue = {
    code: IssueCode;
    severity: Severity;
    /** 'deck.json', 'slides/<id>.json', or 'slides/[n]' when the file has no readable id */
    file: string;
    /** JSON pointer inside the file; '' is the whole file */
    pointer: string;
    message: string;
};
export type ValidationResult = {
    /** true when no issue has severity 3 */
    ok: boolean;
    deck: Deck | null;
    slides: Record<SlideId, Slide>;
    issues: Issue[];
};
export type SlideValidation = {
    ok: boolean;
    slide: Slide | null;
    issues: Issue[];
};
/** Maps Zod issues to Issue rows with JSON pointers; unrecognized keys become one row per key. */
export declare function zodIssues(error: z.ZodError, file: string): Issue[];
/** Walks a block and its composite children; the callback gets the block and its pointer. */
export declare function walkBlocks(blocks: ReadonlyArray<Block>, basePointer: string, visit: (block: Block, pointer: string) => void): void;
/** Canonicalizes every Text on the slide in place (SPEC 4.4). */
export declare function canonicalizeSlideText(slide: Slide): void;
/**
 * The grammar text blocks: a whole-box link is refused on them and a run link inside the Text is
 * the way (gslides-parity SPEC 7.2.7, "links on grammar text blocks' whole box"). Every other
 * block (pictures, shapes, boxes, text boxes, icons, diagrams, marks, tables) may carry `link`.
 */
export declare const LINK_REFUSED_BLOCK_TYPES: ReadonlySet<BlockType>;
/**
 * The slide links of a slide (gslides-parity SPEC 7.2.7, 7.2.8): every block `link` naming a
 * slide and every `#s/<id>` run link, with the pointer of the field that carries it. The four
 * keywords (next, previous, first, last) name positions and are never checked against the deck.
 */
export declare function slideLinkRefs(slide: Slide): {
    pointer: string;
    slideId: string;
}[];
/**
 * Validates one slide file alone: migration, schema, normalization. The file label is used in
 * the issues; it defaults to slides/<id>.json when the id is readable.
 */
export declare function validateSlide(input: unknown, fileLabel?: string): SlideValidation;
/** Validates the manifest alone. */
export declare function validateManifest(input: unknown): {
    ok: boolean;
    deck: Deck | null;
    issues: Issue[];
};
/** The accepted input shape: the manifest and the slide files, as an array or keyed by id. */
export type DeckInput = {
    deck: unknown;
    slides: unknown[] | Record<string, unknown>;
};
/**
 * Validates a whole deck: the manifest, every slide, and the cross references between them.
 * `ok` is false when any issue has severity 3; `deck` is null only when the manifest itself
 * failed to parse.
 */
export declare function validateDeck(input: unknown): ValidationResult;
/**
 * The validation of a write that changed the given slides and, at most, the manifest's title
 * (hardening HR-RT#5a, RUST-1): each slide through `validateSlide`, its place in its section when
 * it is an opener, and its references into the manifest (`slideReferenceIssues`); the manifest
 * through `validateManifest` when `manifestChanged`. The rest of the deck is the document the
 * admission already validated, so a write of one slide costs that slide and not the deck. The
 * blocking issues and their order are `validateDocument`'s for such a write on a valid deck; the
 * parity test (packages/realtime admission-parity.test.ts) holds the two equal. The issues of
 * untouched slides are not read.
 */
export declare function validateTouched(document: DeckDocument, slideIds: ReadonlyArray<SlideId>, manifestChanged: boolean): {
    ok: boolean;
    issues: Issue[];
};
/** Validates an in-memory document; the reducer calls this after every write. */
export declare function validateDocument(document: DeckDocument): ValidationResult;
/** Severity 3 issues only, the ones that make `ok` false. */
export declare function blockingIssues(issues: ReadonlyArray<Issue>): Issue[];
/** The blocks of every slide with their addresses, a convenience for callers of the validator. */
export declare function documentBlocks(document: DeckDocument): {
    slideId: SlideId;
    slot: SlotName | 'plate';
    block: Block;
}[];
