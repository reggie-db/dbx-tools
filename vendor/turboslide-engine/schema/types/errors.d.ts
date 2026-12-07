import type { Author } from './mutations.ts';
export declare class ConflictError extends Error {
    readonly status = 409;
    readonly currentRevision: number;
    /** the current document, so the caller's re-read is free */
    readonly current: unknown;
    readonly holder: Author | undefined;
    constructor(message: string, details: {
        currentRevision: number;
        current?: unknown;
        holder?: Author;
    });
}
export declare class NotImplementedError extends Error {
    readonly status = 501;
    readonly action: string;
    readonly milestone: string;
    constructor(action: string, milestone: string);
}
/**
 * A capability the caller lacks on a deck or a record (gslides-parity SPEC-3 6.2, HTTP 403): the
 * body is `{ error: 'forbidden', capability }` and never names the role the person holds or
 * whether another deck or account exists (6.8).
 */
export declare class ForbiddenError extends Error {
    readonly status = 403;
    readonly code = "forbidden";
    readonly capability: string | undefined;
    constructor(message: string, capability?: string);
}
/**
 * A revoked publish token or a stopped link (gslides-parity SPEC-3 6.4, HTTP 410): "This
 * presentation is no longer published".
 */
export declare class GoneError extends Error {
    readonly status = 410;
    readonly code = "gone";
    constructor(message: string);
}
/**
 * A deck the store does not hold (hardening HR-RT#7, RELIABILITY-10): the checkpoint route answers
 * it 404 with `gone: true`, the one answer the deck's object reads as final, and only after the
 * seed route answers 404 for the deck as well. Every other error of the route is a 500 the object
 * retries: a RangeError the reducer, the pointer code or the slug code throws is not a missing
 * deck, and before this every one of them dropped the object's whole tail.
 */
export declare class DeckGoneError extends Error {
    readonly status = 404;
    readonly code = "gone";
    readonly deckId: string;
    constructor(deckId: string);
}
/** The HTTP status an error class maps to on the agent transport; a numeric `status` the error carries wins (docs/archive/rounds/POLISH.md item 120: the assistant's 503 answered 500). */
export declare function errorStatus(error: unknown): number;
/**
 * The seconds a 503 refusal asks its caller to wait, from the `retryAfter` it carries: the store's
 * StorageFrozenError (30 s, the write freeze of docs/hosting.md 10) and StorageLayoutError (5 s,
 * the layout read). Undefined for any other error, so a route sends `Retry-After` only with a
 * wait the refusal named.
 */
export declare function retryAfterOf(error: unknown): number | undefined;
