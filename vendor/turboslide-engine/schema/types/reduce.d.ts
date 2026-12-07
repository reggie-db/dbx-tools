import type { DeckDocument } from './deck.ts';
import type { SlideId } from './ids.ts';
import type { Author, Mutation, Write } from './mutations.ts';
import type { Issue } from './validate.ts';
export type LogEntry = {
    revision: number;
    baseRevision: number;
    author: Author;
    note?: string;
    createdAt: string;
    mutations: Mutation[];
    /** applying these in order returns the document to baseRevision */
    inverse: Mutation[];
};
export type ApplyOptions = {
    /** the timestamp written to updatedAt and the log entry; defaults to the clock */
    now?: string;
    /** resolves the document of a named version for version.restore */
    resolveVersion?: (n: number) => DeckDocument | undefined;
};
export type ApplyResult = {
    ok: true;
    document: DeckDocument;
    inverse: Mutation[];
    entry: LogEntry;
    issues: Issue[];
} | {
    ok: false;
    code: 'conflict';
    message: string;
    current: DeckDocument;
    currentRevision: number;
} | {
    ok: false;
    code: 'invalid';
    message: string;
    index?: number;
    issues: Issue[];
};
/**
 * The deck title a blank deck starts with: the store's `DEFAULT_BLANK_TITLE` and the chrome's
 * `TITLE_ROW.untitled`, spelled here because the store's templates module reaches `node:fs` and
 * the chrome sits downstream of this package (apps/studio's blob-admission.test.ts pins the
 * three agree).
 */
export declare const UNTITLED_DECK_TITLE = "Untitled presentation";
/**
 * The Text the deck's title follows (docs/archive/rounds/SYNC.md 3.4): the heading of the deck's first title
 * slide in section order, whether a grammar title slide (the `heading` field) or a title slide
 * converted to a canvas (canvas.ts keeps `grammar.kind` 'title' and the heading block's id as the
 * second id of its main slot, `heading` by default). Null for a deck without one.
 */
export declare function deckTitleSource(document: DeckDocument): {
    slideId: SlideId;
    blockId: string;
} | null;
/**
 * Applies one mutation in place and returns its inverse. Throws RangeError for an unknown id or
 * slot and TypeError for malformed input; the caller has cloned the document.
 */
export declare function applyMutation(document: DeckDocument, mutation: Mutation, options?: ApplyOptions): Mutation[];
/** Applies mutations to a clone and returns the new document with the inverse list in undo order. */
export declare function applyMutations(document: DeckDocument, mutations: ReadonlyArray<Mutation>, options?: ApplyOptions): {
    document: DeckDocument;
    inverse: Mutation[];
};
/** The slides a list of slide level mutations writes, in order; null when one of them is not slide level. */
export declare function slideLevelTargets(mutations: ReadonlyArray<Mutation>): SlideId[] | null;
/**
 * `applyMutations` for the admission alone (RUST-1, CRIT-M17; hardening HR-RT#5a). When every
 * mutation writes one slide (`slideLevelTargets`), the manifest object and the slide map are
 * copied shallowly and only the slides the mutations name are cloned, so an entry costs the
 * slides it writes and not the deck: the title rule writes `deck.title`, a field of the copy.
 * Every other list falls back to `applyMutations`'s deep copy. The answer shares every untouched
 * slide and the manifest's nested values with `document`, so no caller may write through it:
 * `applyMutations` keeps its deep copy for every other caller, the browser included, and the
 * parity tests deep freeze the base documents so a write through an alias throws. `touched` names
 * the cloned slides, null on the fallback.
 */
export declare function applyMutationsTouched(document: DeckDocument, mutations: ReadonlyArray<Mutation>, options?: ApplyOptions): {
    document: DeckDocument;
    inverse: Mutation[];
    touched: SlideId[] | null;
};
/**
 * The reducer. A stale baseRevision returns the current document (the transport maps it to 409);
 * a mutation that throws or a result that fails validation at severity 3 returns `invalid` and
 * leaves the input untouched.
 */
export declare function applyWrite(document: DeckDocument, write: Write, options?: ApplyOptions): ApplyResult;
