import type { DeckDocument } from './deck.ts';
import type { Mutation } from './mutations.ts';
/** The mutation list that turns document a into document b. */
export declare function diffDecks(a: DeckDocument, b: DeckDocument): Mutation[];
/** One line of plain prose per mutation, for `turboslide diff` and the version list (SPEC 7.2). */
export declare function describeMutation(mutation: Mutation): string;
