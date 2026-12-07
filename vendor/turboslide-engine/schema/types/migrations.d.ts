import type { z } from 'zod';
import type { Slide } from './deck.ts';
export type MigrationTarget = 'deck' | 'slide';
export type Migration = {
    from: number;
    to: number;
    /** One sentence for the issue message and the docs. */
    note: string;
    deck: (raw: Record<string, unknown>) => Record<string, unknown>;
    slide: (raw: Record<string, unknown>) => Record<string, unknown>;
};
export declare const CURRENT_SCHEMA_VERSION: number;
export declare const CURRENT_SCHEMA_MINOR: number;
export declare const MIGRATIONS: ReadonlyArray<Migration>;
export type MigrationResult = {
    value: Record<string, unknown>;
    /** The versions the document passed through: [] when it was already current. */
    applied: number[];
    /** Set when the document claims a version newer than this package knows. */
    ahead?: number;
};
/** The minor a file was written at: its `schemaMinor` when that is an integer above 0, else 0. */
export declare function readMinor(raw: Record<string, unknown>): number;
/** Runs the migration chain on a raw manifest or slide up to the current version. */
export declare function migrate(raw: Record<string, unknown>, target: MigrationTarget): MigrationResult;
/**
 * The documents chain over a list of raw mutations, as a version record stores them: the slide
 * of a `slide.insert` or a `slide.replace` is migrated like a slide file, so a record written
 * before a migration replays after it. Every other entry, and a value that is not a list, comes
 * back as it is for the schema to judge. The input is never changed in place.
 */
export declare function migrateMutations(list: unknown): unknown;
/**
 * The slide a `slide.insert` or a `slide.replace` carries, read the way a slide file is: the
 * chain first, then the schema, keeping the fields of a newer minor. The reducer's one parse of a
 * slide, so the undo of a removal and the restore of a version replay a slide a newer release
 * wrote after a rollback.
 */
export declare function parseMutationSlide(raw: unknown): TolerantParse<Slide>;
/** A field kept from a newer minor: where it was, as a JSON pointer, and the minor that wrote it. */
export type KeptField = {
    pointer: string;
    minor: number;
};
export type TolerantParse<T> = {
    success: true;
    data: T;
    kept: KeptField[];
} | {
    success: false;
    error: z.ZodError;
};
/**
 * Parses `value` with `schema`; a value of a newer minor whose only faults are fields this
 * release does not know is parsed without them, and the fields are put back on the parsed
 * value in the places and the key order they had, so a canonical file written by the newer
 * release serializes to the same bytes (RELIABILITY-19). Anything else fails as `safeParse` does.
 * `minor` is the minor of a value that carries no `schemaMinor` of its own, 0 when not given: an
 * action's answer, built from documents whose stamps it does not carry (the wave 3b verify's
 * finding 2), passes the minor that holds for it.
 */
export declare function parseTolerant<T>(schema: z.ZodType<T>, value: unknown, options?: {
    minor?: number;
}): TolerantParse<T>;
export declare function isRecord(value: unknown): value is Record<string, unknown>;
