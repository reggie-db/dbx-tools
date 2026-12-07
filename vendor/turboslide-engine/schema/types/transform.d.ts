import type { MarkMutation, Mutation, SpliceMutation, TextOp } from './mutations.ts';
/** A splice's shape without its address, for the range arithmetic. */
export type Splice = {
    at: number;
    remove: number;
    insert: string;
};
/**
 * Which side wins a tie at one offset: `left` keeps its insertion before the other's, `right`
 * lands after it. For marks the admission transforms the incoming op as `right` against every
 * entry since its base, so server order breaks the tie (the later arrival wins the flag) and every
 * client converges (02 3.3). For two inserts at one offset the side is `insertTieSide`'s, by the
 * two authors' client ids, the same on the server and on every client (the header's last
 * paragraph); server order is the fallback for a client that did not declare the rule.
 */
export type Side = 'left' | 'right';
/**
 * The side of an insert in a tie with another author's insert at the same offset, by the two
 * authors' client ids: the lower id keeps the left, and equal ids (one author against their own
 * record, which the transform never meets) land after. Pure and symmetric, so the server (the
 * POST's client against the landed record's) and the client (its own id against the remote
 * entry's) read one answer from one pair; a blob tier record written without an origin travels
 * as `store` (blob.ts `entryOfRecord`) and every client id sorts before it, on both ends alike.
 */
export declare function insertTieSide(opClientId: string, againstClientId: string): Side;
/**
 * A plain text range moved by a splice that happened before it was read (08 1.2): an insert at or
 * before the start moves both ends, inside grows the range, a delete before shrinks the offsets,
 * overlapping trims, covering collapses the range to [start, start]. The insertion of a
 * replacement (remove and insert together) lands outside the range when it begins at or before
 * the trimmed start, inside when it begins within it.
 */
export declare function shiftRange(range: readonly [number, number], splice: Splice): [number, number];
/**
 * `op` rewritten to apply after `against` did, both written against the same text. The deletion
 * of `op` loses what `against` removed and splits in two around what `against` inserted inside
 * it, so an admitted insertion is never deleted by a concurrent range; the insertion of `op`
 * lands where its offset moved, before or after a concurrent insertion at the same offset by
 * `side`. Zero splices when `op` removed characters `against` removed entirely and inserted
 * nothing; one in the common case; two when a concurrent insertion split the deletion. The
 * answers share one frame and are ordered by descending offset (the header's rule).
 */
export declare function transformSplice(op: SpliceMutation, against: SpliceMutation, side: Side): SpliceMutation[];
/**
 * A mark rewritten to apply after a splice did: the range loses what the splice removed and, for
 * the marks kind against an insertion without pinned flags, grows over a concurrent insertion
 * that takes the marks (inside the range or at its end, the reducer's rule for the inserted
 * characters). A case change, and any mark against an insertion whose flags are pinned, is split
 * in two around a concurrent insertion inside it so the inserted characters keep their case and
 * their flags on every client. Empty when the splice removed the whole range.
 */
export declare function transformMark(op: MarkMutation, against: SpliceMutation): MarkMutation[];
/**
 * A mark against a concurrent mark on one Text: ranges never move, so the op is unchanged unless
 * both write one flag (or one case) differently over an overlap, where the later arrival wins
 * (SPEC-3 3.5 last writer wins by server order): the `right` side applies unchanged and the
 * `left` side drops the conflicting keys over the overlap, keeping its other keys and its
 * non overlapping pieces.
 */
export declare function transformMarkAgainstMark(op: MarkMutation, against: MarkMutation, side: Side): MarkMutation[];
/** True for the two ops the admission transforms (SPEC-3 3.4). */
export declare function isTextOp(mutation: Mutation): mutation is TextOp;
/** True when two text ops name the same Text. */
export declare function sameText(a: TextOp, b: TextOp): boolean;
/**
 * True when `against` rewrites or removes the Text `op` names as a whole (SPEC-3 3.5), so the
 * text op cannot be placed and returns to its author: the string is last writer wins. This is the
 * one rule (hardening HR-RT#3, RUST-2; question 12's default): the admission in the object and on
 * the function (@turboslide/realtime room-core) and the browser's rebase read it, so the browser
 * never drops typing the room would admit and never keeps typing the room would refuse.
 *
 * - `text.replace` of the op's pointer.
 * - `block.set` of the pointer or of a parent of it (the block's value at `''`, an item list
 *   above an item's text).
 * - `block.remove` of the block.
 * - `slide.set` of a slide field (`/heading`, `/lead`, `/big`) when the op names that field: a
 *   whole value write of the field's text run (docs/archive/rounds/SYNC.md 3.4). Any other slide
 *   pointer rewrites no Text: the notes, the layout, a field's own face (`/typography/<field>`,
 *   build/field-fonts.md 2) leave a colleague's typing where it is.
 * - `slide.replace` when the op's block does not survive in the new slide; a block whose id
 *   survives (a canvas conversion, the source drawer) keeps its typing and is re-anchored.
 * - `slide.remove` of the slide, and every `version.restore`.
 *
 * The switch names every `Mutation` op and ends in a `never` check, so a new mutation is a type
 * error here until someone decides whether it rewrites a Text.
 */
export declare function rewritesText(against: Mutation, op: TextOp): boolean;
/**
 * The general step of the admission: a text op is transformed against a text op on the same Text;
 * a text op against a whole Text rewrite of its Text is returned to its author (an empty list, the
 * caller answers with the content, SPEC-3 3.5); every other mutation passes through unchanged.
 * `side` is the tie of two marks (server order); `insertTie` the tie of two inserts at one offset
 * (`insertTieSide` when the caller knows both authors' client ids), `side` when not given.
 */
export declare function transformMutation(mutation: Mutation, against: Mutation, side: Side, insertTie?: Side): Mutation[];
/**
 * `mutation` transformed against every mutation of `history` in order, as the later arrival. The
 * rows an earlier step produced share one frame (the header's rule), so each is transformed
 * against the next op on its own and the list stays applicable in order.
 */
export declare function transformAgainst(mutation: Mutation, history: ReadonlyArray<Mutation>): Mutation[];
