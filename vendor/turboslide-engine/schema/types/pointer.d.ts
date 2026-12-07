export type Pointer = string;
export declare function escapeToken(token: string): string;
export declare function unescapeToken(token: string): string;
/** '/a/b/0' becomes ['a', 'b', '0']; '' is the whole document. */
export declare function parsePointer(pointer: Pointer): string[];
export declare function joinPointer(segments: ReadonlyArray<string | number>): Pointer;
/** Appends segments to a pointer: appendPointer('/items', 3, 'text') is '/items/3/text'. */
export declare function appendPointer(base: Pointer, ...segments: ReadonlyArray<string | number>): Pointer;
/** Reads the value at a pointer; undefined when any segment is missing. */
export declare function getAt(document: unknown, pointer: Pointer): unknown;
export declare function hasAt(document: unknown, pointer: Pointer): boolean;
/**
 * Writes a value at a pointer. On an array the token may be an existing index, the length (append)
 * or '-' (append). Passing undefined removes the key or element (SPEC 4.2 slide.set: a missing
 * value deletes, since JSON cannot carry undefined).
 */
export declare function setAt(document: unknown, pointer: Pointer, value: unknown): void;
/** Removes the value at a pointer and returns it; throws when it is missing. */
export declare function removeAt(document: unknown, pointer: Pointer): unknown;
/** Structured clone for plain JSON data; the reducer and the diff never share references. */
export declare function cloneJson<T>(value: T): T;
/** Deep equality for plain JSON data with key order ignored. */
export declare function jsonEqual(a: unknown, b: unknown): boolean;
