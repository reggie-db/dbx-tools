import { z } from 'zod';
import type { DeckDocument } from './deck.ts';
import type { BlockId, SlideId } from './ids.ts';
import type { Mutation } from './mutations.ts';
/** A 26 character lower case Crockford base32 ULID: time ordered, so a list sorted by id is sorted by creation. */
export declare const ULID_PATTERN: RegExp;
export declare const threadIdSchema: z.ZodString;
export declare const commentIdSchema: z.ZodString;
/**
 * A principal id (SPEC-3 0.17): `anon_<uuid>` for a sealed cookie, `usr_<id>` for an account,
 * `agent:<tokenId>` for an API key. A checkout's file store author is `local:<name>`. The schema
 * refuses control characters and bidi controls and nothing else, so the identity package owns the
 * formats; `principalKind` reads them.
 */
export declare const PRINCIPAL_ID_PATTERN: RegExp;
export declare const principalIdSchema: z.ZodString;
export type PrincipalKind = 'anonymous' | 'account' | 'agent' | 'local' | 'unknown';
export declare function principalKind(principalId: string): PrincipalKind;
/** The caps of 08 1.3. */
export declare const COMMENT_CAPS: {
    readonly bodyCodePoints: 4000;
    readonly mentions: 20;
    readonly replies: 100;
    readonly threadsPerSlide: 200;
    readonly threadsPerDeck: 5000;
    readonly quotedCodePoints: 200;
    readonly labelCodePoints: 40;
};
/** A display label as stored beside a comment: at most 40 code points, no control or bidi characters. */
export declare const labelSchema: z.ZodString;
/** The six anchor kinds (SPEC-3 5.1; 08 1.1 maps Google's to them). */
export type CommentAnchor = {
    kind: 'deck';
} | {
    kind: 'slide';
    slideId: SlideId;
} | {
    kind: 'block';
    slideId: SlideId;
    blockId: BlockId;
} | {
    kind: 'text';
    slideId: SlideId;
    blockId: BlockId;
    /** A Text pointer of the block's catalog (`/text`, `/items/3/text`). */
    path: string;
    /** [start, end] in the plain text of the Text, one character per paragraph break. */
    range: [number, number];
    /** The plain text the range covered when the thread was made, at most 200 code points. */
    quoted: string;
} | {
    kind: 'cell';
    slideId: SlideId;
    blockId: BlockId;
    cell: [number, number];
} | {
    kind: 'notes';
    slideId: SlideId;
};
export type CommentAnchorKind = CommentAnchor['kind'];
export declare const COMMENT_ANCHOR_KINDS: readonly ['deck', 'slide', 'block', 'text', 'cell', 'notes'];
export declare const commentAnchorSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    kind: z.ZodLiteral<"deck">;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"slide">;
    slideId: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"block">;
    slideId: z.ZodString;
    blockId: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"text">;
    slideId: z.ZodString;
    blockId: z.ZodString;
    path: z.ZodString;
    range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    quoted: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"cell">;
    slideId: z.ZodString;
    blockId: z.ZodString;
    cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"notes">;
    slideId: z.ZodString;
}, z.core.$strict>], "kind">;
/** The slide an anchor names, if any. */
export declare function anchorSlideId(anchor: CommentAnchor): SlideId | undefined;
/** Who wrote a comment: the principal plus the label at the time (03 E2). */
export type CommentAuthor = {
    principalId: string;
    label: string;
    kind: 'human' | 'agent';
};
export declare const commentAuthorSchema: z.ZodObject<{
    principalId: z.ZodString;
    label: z.ZodString;
    kind: z.ZodEnum<{
        agent: "agent";
        human: "human";
    }>;
}, z.core.$strict>;
/** A mention inside a body: a principal, or an invitation the share dialog issued (SPEC-3 5.4). */
export type Mention = {
    kind: 'principal';
    principalId: string;
} | {
    kind: 'invite';
    inviteId: string;
};
export declare const mentionSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    kind: z.ZodLiteral<"principal">;
    principalId: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    kind: z.ZodLiteral<"invite">;
    inviteId: z.ZodString;
}, z.core.$strict>], "kind">;
/** The body is plain text; `{@n}` tokens name `mentions[n]`. Never markup. */
export type CommentBody = {
    text: string;
    mentions: Mention[];
};
/**
 * The refinement of 08 1.1: every `{@n}` names an existing mention and no other `{` appears, so a
 * body can never smuggle markup or an unresolved token.
 */
export declare function bodyProblem(body: CommentBody): string | null;
export declare const commentBodySchema: z.ZodObject<{
    text: z.ZodString;
    mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"principal">;
        principalId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"invite">;
        inviteId: z.ZodString;
    }, z.core.$strict>], "kind">>;
}, z.core.$strict>;
/** The mention indexes a body names, in order of appearance, once each. */
export declare function mentionedIndexes(text: string): number[];
/** The 24 reactions (SPEC-3 5.1): the palette is data, so a reaction never carries free text. */
export declare const EMOJI_PALETTE: readonly ['👍', '👎', '❤️', '🎉', '😂', '😮', '😢', '🙏', '👀', '✅', '❌', '🔥', '💯', '🚀', '👏', '🤔', '⭐', '💡', '⚠️', '❓', '➕', '➖', '🙌', '😍'];
export type Emoji = (typeof EMOJI_PALETTE)[number];
export declare const emojiSchema: z.ZodEnum<{
    "\u26A0\uFE0F": "⚠️";
    "\u2705": "✅";
    "\u274C": "❌";
    "\u2753": "❓";
    "\u2764\uFE0F": "❤️";
    "\u2795": "➕";
    "\u2796": "➖";
    "\u2B50": "⭐";
    "\uD83C\uDF89": "🎉";
    "\uD83D\uDC40": "👀";
    "\uD83D\uDC4D": "👍";
    "\uD83D\uDC4E": "👎";
    "\uD83D\uDC4F": "👏";
    "\uD83D\uDCA1": "💡";
    "\uD83D\uDCAF": "💯";
    "\uD83D\uDD25": "🔥";
    "\uD83D\uDE02": "😂";
    "\uD83D\uDE0D": "😍";
    "\uD83D\uDE22": "😢";
    "\uD83D\uDE2E": "😮";
    "\uD83D\uDE4C": "🙌";
    "\uD83D\uDE4F": "🙏";
    "\uD83D\uDE80": "🚀";
    "\uD83E\uDD14": "🤔";
}>;
export type Reaction = {
    emoji: Emoji;
    principalIds: string[];
};
export declare const reactionSchema: z.ZodObject<{
    emoji: z.ZodEnum<{
        "\u26A0\uFE0F": "⚠️";
        "\u2705": "✅";
        "\u274C": "❌";
        "\u2753": "❓";
        "\u2764\uFE0F": "❤️";
        "\u2795": "➕";
        "\u2796": "➖";
        "\u2B50": "⭐";
        "\uD83C\uDF89": "🎉";
        "\uD83D\uDC40": "👀";
        "\uD83D\uDC4D": "👍";
        "\uD83D\uDC4E": "👎";
        "\uD83D\uDC4F": "👏";
        "\uD83D\uDCA1": "💡";
        "\uD83D\uDCAF": "💯";
        "\uD83D\uDD25": "🔥";
        "\uD83D\uDE02": "😂";
        "\uD83D\uDE0D": "😍";
        "\uD83D\uDE22": "😢";
        "\uD83D\uDE2E": "😮";
        "\uD83D\uDE4C": "🙌";
        "\uD83D\uDE4F": "🙏";
        "\uD83D\uDE80": "🚀";
        "\uD83E\uDD14": "🤔";
    }>;
    principalIds: z.ZodArray<z.ZodString>;
}, z.core.$strict>;
/** A stamp of who did something and when. */
export type Stamp = {
    at: string;
    by: string;
};
export declare const stampSchema: z.ZodObject<{
    at: z.ZodString;
    by: z.ZodString;
}, z.core.$strict>;
export type Comment = {
    id: string;
    author: CommentAuthor;
    createdAt: string;
    editedAt?: string;
    body: CommentBody;
    reactions?: Reaction[];
    /** A tombstone keeps the slot and the replies; the body is gone from every read (30 day restore). */
    deleted?: Stamp;
};
export declare const commentSchema: z.ZodObject<{
    id: z.ZodString;
    author: z.ZodObject<{
        principalId: z.ZodString;
        label: z.ZodString;
        kind: z.ZodEnum<{
            agent: "agent";
            human: "human";
        }>;
    }, z.core.$strict>;
    createdAt: z.ZodString;
    editedAt: z.ZodOptional<z.ZodString>;
    body: z.ZodObject<{
        text: z.ZodString;
        mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"principal">;
            principalId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"invite">;
            inviteId: z.ZodString;
        }, z.core.$strict>], "kind">>;
    }, z.core.$strict>;
    reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
        emoji: z.ZodEnum<{
            "\u26A0\uFE0F": "⚠️";
            "\u2705": "✅";
            "\u274C": "❌";
            "\u2753": "❓";
            "\u2764\uFE0F": "❤️";
            "\u2795": "➕";
            "\u2796": "➖";
            "\u2B50": "⭐";
            "\uD83C\uDF89": "🎉";
            "\uD83D\uDC40": "👀";
            "\uD83D\uDC4D": "👍";
            "\uD83D\uDC4E": "👎";
            "\uD83D\uDC4F": "👏";
            "\uD83D\uDCA1": "💡";
            "\uD83D\uDCAF": "💯";
            "\uD83D\uDD25": "🔥";
            "\uD83D\uDE02": "😂";
            "\uD83D\uDE0D": "😍";
            "\uD83D\uDE22": "😢";
            "\uD83D\uDE2E": "😮";
            "\uD83D\uDE4C": "🙌";
            "\uD83D\uDE4F": "🙏";
            "\uD83D\uDE80": "🚀";
            "\uD83E\uDD14": "🤔";
        }>;
        principalIds: z.ZodArray<z.ZodString>;
    }, z.core.$strict>>>;
    deleted: z.ZodOptional<z.ZodObject<{
        at: z.ZodString;
        by: z.ZodString;
    }, z.core.$strict>>;
}, z.core.$strict>;
/** An assignment (Google's action item): who, by whom, when, and the done stamp. */
export type Assignment = {
    to: Mention;
    by: string;
    at: string;
    done?: Stamp;
};
export declare const assignmentSchema: z.ZodObject<{
    to: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"principal">;
        principalId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"invite">;
        inviteId: z.ZodString;
    }, z.core.$strict>], "kind">;
    by: z.ZodString;
    at: z.ZodString;
    done: z.ZodOptional<z.ZodObject<{
        at: z.ZodString;
        by: z.ZodString;
    }, z.core.$strict>>;
}, z.core.$strict>;
export type Thread = {
    id: string;
    deckId: string;
    anchor: CommentAnchor;
    /** The first comment is the thread's own; `replies` follow in order. */
    comment: Comment;
    replies: Comment[];
    resolved?: Stamp;
    assignee?: Assignment;
    createdAt: string;
    updatedAt: string;
    /** The comments revision that last touched this thread (08 2.4), independent of deck.revision. */
    revision: number;
};
export declare const threadSchema: z.ZodObject<{
    id: z.ZodString;
    deckId: z.ZodString;
    anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"deck">;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"slide">;
        slideId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"block">;
        slideId: z.ZodString;
        blockId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"text">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        quoted: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"cell">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"notes">;
        slideId: z.ZodString;
    }, z.core.$strict>], "kind">;
    comment: z.ZodObject<{
        id: z.ZodString;
        author: z.ZodObject<{
            principalId: z.ZodString;
            label: z.ZodString;
            kind: z.ZodEnum<{
                agent: "agent";
                human: "human";
            }>;
        }, z.core.$strict>;
        createdAt: z.ZodString;
        editedAt: z.ZodOptional<z.ZodString>;
        body: z.ZodObject<{
            text: z.ZodString;
            mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"principal">;
                principalId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"invite">;
                inviteId: z.ZodString;
            }, z.core.$strict>], "kind">>;
        }, z.core.$strict>;
        reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
            emoji: z.ZodEnum<{
                "\u26A0\uFE0F": "⚠️";
                "\u2705": "✅";
                "\u274C": "❌";
                "\u2753": "❓";
                "\u2764\uFE0F": "❤️";
                "\u2795": "➕";
                "\u2796": "➖";
                "\u2B50": "⭐";
                "\uD83C\uDF89": "🎉";
                "\uD83D\uDC40": "👀";
                "\uD83D\uDC4D": "👍";
                "\uD83D\uDC4E": "👎";
                "\uD83D\uDC4F": "👏";
                "\uD83D\uDCA1": "💡";
                "\uD83D\uDCAF": "💯";
                "\uD83D\uDD25": "🔥";
                "\uD83D\uDE02": "😂";
                "\uD83D\uDE0D": "😍";
                "\uD83D\uDE22": "😢";
                "\uD83D\uDE2E": "😮";
                "\uD83D\uDE4C": "🙌";
                "\uD83D\uDE4F": "🙏";
                "\uD83D\uDE80": "🚀";
                "\uD83E\uDD14": "🤔";
            }>;
            principalIds: z.ZodArray<z.ZodString>;
        }, z.core.$strict>>>;
        deleted: z.ZodOptional<z.ZodObject<{
            at: z.ZodString;
            by: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>;
    replies: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        author: z.ZodObject<{
            principalId: z.ZodString;
            label: z.ZodString;
            kind: z.ZodEnum<{
                agent: "agent";
                human: "human";
            }>;
        }, z.core.$strict>;
        createdAt: z.ZodString;
        editedAt: z.ZodOptional<z.ZodString>;
        body: z.ZodObject<{
            text: z.ZodString;
            mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"principal">;
                principalId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"invite">;
                inviteId: z.ZodString;
            }, z.core.$strict>], "kind">>;
        }, z.core.$strict>;
        reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
            emoji: z.ZodEnum<{
                "\u26A0\uFE0F": "⚠️";
                "\u2705": "✅";
                "\u274C": "❌";
                "\u2753": "❓";
                "\u2764\uFE0F": "❤️";
                "\u2795": "➕";
                "\u2796": "➖";
                "\u2B50": "⭐";
                "\uD83C\uDF89": "🎉";
                "\uD83D\uDC40": "👀";
                "\uD83D\uDC4D": "👍";
                "\uD83D\uDC4E": "👎";
                "\uD83D\uDC4F": "👏";
                "\uD83D\uDCA1": "💡";
                "\uD83D\uDCAF": "💯";
                "\uD83D\uDD25": "🔥";
                "\uD83D\uDE02": "😂";
                "\uD83D\uDE0D": "😍";
                "\uD83D\uDE22": "😢";
                "\uD83D\uDE2E": "😮";
                "\uD83D\uDE4C": "🙌";
                "\uD83D\uDE4F": "🙏";
                "\uD83D\uDE80": "🚀";
                "\uD83E\uDD14": "🤔";
            }>;
            principalIds: z.ZodArray<z.ZodString>;
        }, z.core.$strict>>>;
        deleted: z.ZodOptional<z.ZodObject<{
            at: z.ZodString;
            by: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    resolved: z.ZodOptional<z.ZodObject<{
        at: z.ZodString;
        by: z.ZodString;
    }, z.core.$strict>>;
    assignee: z.ZodOptional<z.ZodObject<{
        to: z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"principal">;
            principalId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"invite">;
            inviteId: z.ZodString;
        }, z.core.$strict>], "kind">;
        by: z.ZodString;
        at: z.ZodString;
        done: z.ZodOptional<z.ZodObject<{
            at: z.ZodString;
            by: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>>;
    createdAt: z.ZodString;
    updatedAt: z.ZodString;
    revision: z.ZodNumber;
}, z.core.$strict>;
export type CommentsIndexRow = {
    id: string;
    slideId?: SlideId;
    kind: CommentAnchorKind;
    open: boolean;
    updatedAt: string;
    /** The comment count, replies included, tombstones excluded. */
    count: number;
    assignee?: Mention;
    /** The md5 etag of the thread file's bytes on the Blob store, the mirror's staleness proof. */
    etag?: string;
};
export type CommentsIndex = {
    schemaVersion: 1;
    deckId: string;
    /** The comments' own counter, bumped by every write. */
    revision: number;
    updatedAt: string;
    threads: CommentsIndexRow[];
};
export declare const commentsIndexSchema: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    deckId: z.ZodString;
    revision: z.ZodNumber;
    updatedAt: z.ZodString;
    threads: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        slideId: z.ZodOptional<z.ZodString>;
        kind: z.ZodEnum<{
            block: "block";
            cell: "cell";
            deck: "deck";
            notes: "notes";
            slide: "slide";
            text: "text";
        }>;
        open: z.ZodBoolean;
        updatedAt: z.ZodString;
        count: z.ZodNumber;
        assignee: z.ZodOptional<z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"principal">;
            principalId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"invite">;
            inviteId: z.ZodString;
        }, z.core.$strict>], "kind">>;
        etag: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
}, z.core.$strict>;
/** authors.json: principal id to the last label and kind seen, the PPTX author list's source. */
export type CommentAuthors = Record<string, {
    label: string;
    kind: 'human' | 'agent';
}>;
export declare const commentAuthorsSchema: z.ZodRecord<z.ZodString, z.ZodObject<{
    label: z.ZodString;
    kind: z.ZodEnum<{
        agent: "agent";
        human: "human";
    }>;
}, z.core.$strict>>;
/** The index row of a thread. */
export declare function indexRowOf(thread: Thread): CommentsIndexRow;
export type CommentOp = {
    op: 'add';
    thread: Thread;
} | {
    op: 'reply';
    threadId: string;
    comment: Comment;
} | {
    op: 'edit';
    threadId: string;
    commentId: string;
    body: CommentBody;
    editedAt: string;
    by: string;
    /** The thread's updatedAt the caller read; 409 when the thread moved (08 3.2). */
    expectedUpdatedAt?: string;
} | {
    op: 'delete';
    threadId: string;
    commentId: string;
    at: string;
    by: string;
    restore?: true;
} | {
    op: 'resolve';
    threadId: string;
    at: string;
    by: string;
} | {
    op: 'reopen';
    threadId: string;
    at: string;
    by: string;
} | {
    op: 'assign';
    threadId: string;
    to: Mention | null;
    at: string;
    by: string;
} | {
    op: 'reassign';
    threadId: string;
    to: Mention;
    at: string;
    by: string;
} | {
    op: 'done';
    threadId: string;
    at: string;
    by: string;
} | {
    op: 'react';
    threadId: string;
    commentId: string;
    emoji: Emoji;
    principalId: string;
} | {
    op: 'unreact';
    threadId: string;
    commentId: string;
    emoji: Emoji;
    principalId: string;
} | {
    op: 'move';
    threadId: string;
    anchor: CommentAnchor;
    at: string;
    by: string;
    expectedUpdatedAt?: string;
}
/** The anchor after a text op moved it (0.52); emitted by the admission or the file store, never by a person. */
 | {
    op: 'shift';
    threadId: string;
    anchor: CommentAnchor;
};
export type CommentOpName = CommentOp['op'];
export declare const COMMENT_OPS: readonly ["add", "reply", "edit", "delete", "resolve", "reopen", "assign", "reassign", "done", "react", "unreact", "move", "shift"];
export declare const commentOpSchema: z.ZodDiscriminatedUnion<[z.ZodObject<{
    op: z.ZodLiteral<"add">;
    thread: z.ZodObject<{
        id: z.ZodString;
        deckId: z.ZodString;
        anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"deck">;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"slide">;
            slideId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"block">;
            slideId: z.ZodString;
            blockId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"text">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            path: z.ZodString;
            range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
            quoted: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"cell">;
            slideId: z.ZodString;
            blockId: z.ZodString;
            cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"notes">;
            slideId: z.ZodString;
        }, z.core.$strict>], "kind">;
        comment: z.ZodObject<{
            id: z.ZodString;
            author: z.ZodObject<{
                principalId: z.ZodString;
                label: z.ZodString;
                kind: z.ZodEnum<{
                    agent: "agent";
                    human: "human";
                }>;
            }, z.core.$strict>;
            createdAt: z.ZodString;
            editedAt: z.ZodOptional<z.ZodString>;
            body: z.ZodObject<{
                text: z.ZodString;
                mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    kind: z.ZodLiteral<"principal">;
                    principalId: z.ZodString;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"invite">;
                    inviteId: z.ZodString;
                }, z.core.$strict>], "kind">>;
            }, z.core.$strict>;
            reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
                emoji: z.ZodEnum<{
                    "\u26A0\uFE0F": "⚠️";
                    "\u2705": "✅";
                    "\u274C": "❌";
                    "\u2753": "❓";
                    "\u2764\uFE0F": "❤️";
                    "\u2795": "➕";
                    "\u2796": "➖";
                    "\u2B50": "⭐";
                    "\uD83C\uDF89": "🎉";
                    "\uD83D\uDC40": "👀";
                    "\uD83D\uDC4D": "👍";
                    "\uD83D\uDC4E": "👎";
                    "\uD83D\uDC4F": "👏";
                    "\uD83D\uDCA1": "💡";
                    "\uD83D\uDCAF": "💯";
                    "\uD83D\uDD25": "🔥";
                    "\uD83D\uDE02": "😂";
                    "\uD83D\uDE0D": "😍";
                    "\uD83D\uDE22": "😢";
                    "\uD83D\uDE2E": "😮";
                    "\uD83D\uDE4C": "🙌";
                    "\uD83D\uDE4F": "🙏";
                    "\uD83D\uDE80": "🚀";
                    "\uD83E\uDD14": "🤔";
                }>;
                principalIds: z.ZodArray<z.ZodString>;
            }, z.core.$strict>>>;
            deleted: z.ZodOptional<z.ZodObject<{
                at: z.ZodString;
                by: z.ZodString;
            }, z.core.$strict>>;
        }, z.core.$strict>;
        replies: z.ZodArray<z.ZodObject<{
            id: z.ZodString;
            author: z.ZodObject<{
                principalId: z.ZodString;
                label: z.ZodString;
                kind: z.ZodEnum<{
                    agent: "agent";
                    human: "human";
                }>;
            }, z.core.$strict>;
            createdAt: z.ZodString;
            editedAt: z.ZodOptional<z.ZodString>;
            body: z.ZodObject<{
                text: z.ZodString;
                mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                    kind: z.ZodLiteral<"principal">;
                    principalId: z.ZodString;
                }, z.core.$strict>, z.ZodObject<{
                    kind: z.ZodLiteral<"invite">;
                    inviteId: z.ZodString;
                }, z.core.$strict>], "kind">>;
            }, z.core.$strict>;
            reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
                emoji: z.ZodEnum<{
                    "\u26A0\uFE0F": "⚠️";
                    "\u2705": "✅";
                    "\u274C": "❌";
                    "\u2753": "❓";
                    "\u2764\uFE0F": "❤️";
                    "\u2795": "➕";
                    "\u2796": "➖";
                    "\u2B50": "⭐";
                    "\uD83C\uDF89": "🎉";
                    "\uD83D\uDC40": "👀";
                    "\uD83D\uDC4D": "👍";
                    "\uD83D\uDC4E": "👎";
                    "\uD83D\uDC4F": "👏";
                    "\uD83D\uDCA1": "💡";
                    "\uD83D\uDCAF": "💯";
                    "\uD83D\uDD25": "🔥";
                    "\uD83D\uDE02": "😂";
                    "\uD83D\uDE0D": "😍";
                    "\uD83D\uDE22": "😢";
                    "\uD83D\uDE2E": "😮";
                    "\uD83D\uDE4C": "🙌";
                    "\uD83D\uDE4F": "🙏";
                    "\uD83D\uDE80": "🚀";
                    "\uD83E\uDD14": "🤔";
                }>;
                principalIds: z.ZodArray<z.ZodString>;
            }, z.core.$strict>>>;
            deleted: z.ZodOptional<z.ZodObject<{
                at: z.ZodString;
                by: z.ZodString;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        resolved: z.ZodOptional<z.ZodObject<{
            at: z.ZodString;
            by: z.ZodString;
        }, z.core.$strict>>;
        assignee: z.ZodOptional<z.ZodObject<{
            to: z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"principal">;
                principalId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"invite">;
                inviteId: z.ZodString;
            }, z.core.$strict>], "kind">;
            by: z.ZodString;
            at: z.ZodString;
            done: z.ZodOptional<z.ZodObject<{
                at: z.ZodString;
                by: z.ZodString;
            }, z.core.$strict>>;
        }, z.core.$strict>>;
        createdAt: z.ZodString;
        updatedAt: z.ZodString;
        revision: z.ZodNumber;
    }, z.core.$strict>;
}, z.core.$strict>, z.ZodObject<{
    op: z.ZodLiteral<"reply">;
    threadId: z.ZodString;
    comment: z.ZodObject<{
        id: z.ZodString;
        author: z.ZodObject<{
            principalId: z.ZodString;
            label: z.ZodString;
            kind: z.ZodEnum<{
                agent: "agent";
                human: "human";
            }>;
        }, z.core.$strict>;
        createdAt: z.ZodString;
        editedAt: z.ZodOptional<z.ZodString>;
        body: z.ZodObject<{
            text: z.ZodString;
            mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
                kind: z.ZodLiteral<"principal">;
                principalId: z.ZodString;
            }, z.core.$strict>, z.ZodObject<{
                kind: z.ZodLiteral<"invite">;
                inviteId: z.ZodString;
            }, z.core.$strict>], "kind">>;
        }, z.core.$strict>;
        reactions: z.ZodOptional<z.ZodArray<z.ZodObject<{
            emoji: z.ZodEnum<{
                "\u26A0\uFE0F": "⚠️";
                "\u2705": "✅";
                "\u274C": "❌";
                "\u2753": "❓";
                "\u2764\uFE0F": "❤️";
                "\u2795": "➕";
                "\u2796": "➖";
                "\u2B50": "⭐";
                "\uD83C\uDF89": "🎉";
                "\uD83D\uDC40": "👀";
                "\uD83D\uDC4D": "👍";
                "\uD83D\uDC4E": "👎";
                "\uD83D\uDC4F": "👏";
                "\uD83D\uDCA1": "💡";
                "\uD83D\uDCAF": "💯";
                "\uD83D\uDD25": "🔥";
                "\uD83D\uDE02": "😂";
                "\uD83D\uDE0D": "😍";
                "\uD83D\uDE22": "😢";
                "\uD83D\uDE2E": "😮";
                "\uD83D\uDE4C": "🙌";
                "\uD83D\uDE4F": "🙏";
                "\uD83D\uDE80": "🚀";
                "\uD83E\uDD14": "🤔";
            }>;
            principalIds: z.ZodArray<z.ZodString>;
        }, z.core.$strict>>>;
        deleted: z.ZodOptional<z.ZodObject<{
            at: z.ZodString;
            by: z.ZodString;
        }, z.core.$strict>>;
    }, z.core.$strict>;
}, z.core.$strict>, z.ZodObject<{
    op: z.ZodLiteral<"edit">;
    threadId: z.ZodString;
    commentId: z.ZodString;
    body: z.ZodObject<{
        text: z.ZodString;
        mentions: z.ZodArray<z.ZodDiscriminatedUnion<[z.ZodObject<{
            kind: z.ZodLiteral<"principal">;
            principalId: z.ZodString;
        }, z.core.$strict>, z.ZodObject<{
            kind: z.ZodLiteral<"invite">;
            inviteId: z.ZodString;
        }, z.core.$strict>], "kind">>;
    }, z.core.$strict>;
    editedAt: z.ZodString;
    by: z.ZodString;
    expectedUpdatedAt: z.ZodOptional<z.ZodString>;
}, z.core.$strict>, z.ZodObject<{
    at: z.ZodString;
    by: z.ZodString;
    op: z.ZodLiteral<"delete">;
    threadId: z.ZodString;
    commentId: z.ZodString;
    restore: z.ZodOptional<z.ZodLiteral<true>>;
}, z.core.$strict>, z.ZodObject<{
    at: z.ZodString;
    by: z.ZodString;
    op: z.ZodLiteral<"resolve">;
    threadId: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    at: z.ZodString;
    by: z.ZodString;
    op: z.ZodLiteral<"reopen">;
    threadId: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    at: z.ZodString;
    by: z.ZodString;
    op: z.ZodLiteral<"assign">;
    threadId: z.ZodString;
    to: z.ZodNullable<z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"principal">;
        principalId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"invite">;
        inviteId: z.ZodString;
    }, z.core.$strict>], "kind">>;
}, z.core.$strict>, z.ZodObject<{
    at: z.ZodString;
    by: z.ZodString;
    op: z.ZodLiteral<"reassign">;
    threadId: z.ZodString;
    to: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"principal">;
        principalId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"invite">;
        inviteId: z.ZodString;
    }, z.core.$strict>], "kind">;
}, z.core.$strict>, z.ZodObject<{
    at: z.ZodString;
    by: z.ZodString;
    op: z.ZodLiteral<"done">;
    threadId: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    op: z.ZodLiteral<"react">;
    threadId: z.ZodString;
    commentId: z.ZodString;
    emoji: z.ZodEnum<{
        "\u26A0\uFE0F": "⚠️";
        "\u2705": "✅";
        "\u274C": "❌";
        "\u2753": "❓";
        "\u2764\uFE0F": "❤️";
        "\u2795": "➕";
        "\u2796": "➖";
        "\u2B50": "⭐";
        "\uD83C\uDF89": "🎉";
        "\uD83D\uDC40": "👀";
        "\uD83D\uDC4D": "👍";
        "\uD83D\uDC4E": "👎";
        "\uD83D\uDC4F": "👏";
        "\uD83D\uDCA1": "💡";
        "\uD83D\uDCAF": "💯";
        "\uD83D\uDD25": "🔥";
        "\uD83D\uDE02": "😂";
        "\uD83D\uDE0D": "😍";
        "\uD83D\uDE22": "😢";
        "\uD83D\uDE2E": "😮";
        "\uD83D\uDE4C": "🙌";
        "\uD83D\uDE4F": "🙏";
        "\uD83D\uDE80": "🚀";
        "\uD83E\uDD14": "🤔";
    }>;
    principalId: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    op: z.ZodLiteral<"unreact">;
    threadId: z.ZodString;
    commentId: z.ZodString;
    emoji: z.ZodEnum<{
        "\u26A0\uFE0F": "⚠️";
        "\u2705": "✅";
        "\u274C": "❌";
        "\u2753": "❓";
        "\u2764\uFE0F": "❤️";
        "\u2795": "➕";
        "\u2796": "➖";
        "\u2B50": "⭐";
        "\uD83C\uDF89": "🎉";
        "\uD83D\uDC40": "👀";
        "\uD83D\uDC4D": "👍";
        "\uD83D\uDC4E": "👎";
        "\uD83D\uDC4F": "👏";
        "\uD83D\uDCA1": "💡";
        "\uD83D\uDCAF": "💯";
        "\uD83D\uDD25": "🔥";
        "\uD83D\uDE02": "😂";
        "\uD83D\uDE0D": "😍";
        "\uD83D\uDE22": "😢";
        "\uD83D\uDE2E": "😮";
        "\uD83D\uDE4C": "🙌";
        "\uD83D\uDE4F": "🙏";
        "\uD83D\uDE80": "🚀";
        "\uD83E\uDD14": "🤔";
    }>;
    principalId: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    at: z.ZodString;
    by: z.ZodString;
    op: z.ZodLiteral<"move">;
    threadId: z.ZodString;
    anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"deck">;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"slide">;
        slideId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"block">;
        slideId: z.ZodString;
        blockId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"text">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        quoted: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"cell">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"notes">;
        slideId: z.ZodString;
    }, z.core.$strict>], "kind">;
    expectedUpdatedAt: z.ZodOptional<z.ZodString>;
}, z.core.$strict>, z.ZodObject<{
    op: z.ZodLiteral<"shift">;
    threadId: z.ZodString;
    anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"deck">;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"slide">;
        slideId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"block">;
        slideId: z.ZodString;
        blockId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"text">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        quoted: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"cell">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"notes">;
        slideId: z.ZodString;
    }, z.core.$strict>], "kind">;
}, z.core.$strict>], "op">;
export type OrphanReason = 'slide removed' | 'block removed' | 'text removed' | 'path missing' | 'cell missing' | 'range outside';
/**
 * Where an anchor lands on the document now. `text` carries the current plain characters of the
 * range (clamped to the Text) so a reader sees what is commented on after the words moved; an
 * orphan keeps the anchor (and its `quoted`) so the panel lists it under its slide and a later
 * undo revives it without a write.
 */
export type AnchorResolution = {
    orphaned: false;
    anchor: CommentAnchor;
    slideId?: SlideId;
    blockId?: BlockId;
    /** The block's slot list pointer, `/slots/left` or `/plate/blocks`, for the marker. */
    pointer?: string;
    /** The current plain text of a text anchor's range, clamped to the Text. */
    text?: string;
    /** The anchor cell of a merged cell, when the anchor named a covered cell. */
    cell?: [number, number];
} | {
    orphaned: true;
    reason: OrphanReason;
    anchor: CommentAnchor;
    slideId?: SlideId;
};
export declare const anchorResolutionSchema: z.ZodUnion<readonly [z.ZodObject<{
    orphaned: z.ZodLiteral<false>;
    anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"deck">;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"slide">;
        slideId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"block">;
        slideId: z.ZodString;
        blockId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"text">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        quoted: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"cell">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"notes">;
        slideId: z.ZodString;
    }, z.core.$strict>], "kind">;
    slideId: z.ZodOptional<z.ZodString>;
    blockId: z.ZodOptional<z.ZodString>;
    pointer: z.ZodOptional<z.ZodString>;
    text: z.ZodOptional<z.ZodString>;
    cell: z.ZodOptional<z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>>;
}, z.core.$strict>, z.ZodObject<{
    orphaned: z.ZodLiteral<true>;
    reason: z.ZodEnum<{
        "block removed": "block removed";
        "cell missing": "cell missing";
        "path missing": "path missing";
        "range outside": "range outside";
        "slide removed": "slide removed";
        "text removed": "text removed";
    }>;
    anchor: z.ZodDiscriminatedUnion<[z.ZodObject<{
        kind: z.ZodLiteral<"deck">;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"slide">;
        slideId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"block">;
        slideId: z.ZodString;
        blockId: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"text">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        path: z.ZodString;
        range: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
        quoted: z.ZodString;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"cell">;
        slideId: z.ZodString;
        blockId: z.ZodString;
        cell: z.ZodTuple<[z.ZodNumber, z.ZodNumber], null>;
    }, z.core.$strict>, z.ZodObject<{
        kind: z.ZodLiteral<"notes">;
        slideId: z.ZodString;
    }, z.core.$strict>], "kind">;
    slideId: z.ZodOptional<z.ZodString>;
}, z.core.$strict>]>;
/** The pure resolution of 08 1.2, run at read time by the panel, the markers, the exporter and comment.list. */
export declare function resolveAnchor(document: DeckDocument, anchor: CommentAnchor): AnchorResolution;
export type AnchorShift = {
    threadId: string;
    anchor: CommentAnchor;
};
export type ShiftOptions = {
    /** The document before the mutations, for whole Text rewrites re-placed by their quoted text. */
    before?: DeckDocument;
    /** The document after the mutations. */
    after?: DeckDocument;
};
/**
 * The anchors a mutation list moves (08 1.2): a `text.splice` shifts every text anchor on its
 * Text through `shiftRange` (an insert before moves both ends, inside grows the range, a delete
 * before shrinks the offsets, overlapping trims, covering collapses to [start, start], which
 * `resolveAnchor` reports as text removed while `quoted` is kept). A whole Text rewrite re-places
 * an anchor where its quoted text occurs exactly once in the new Text, else collapses it. Returns
 * the threads with their anchors moved and one shift entry per changed anchor, the
 * `comment.shift` entries the admission and the file store emit (0.52). Pure.
 */
export declare function shiftAnchors(threads: ReadonlyArray<Thread>, mutations: ReadonlyArray<Mutation>, options?: ShiftOptions): {
    threads: Thread[];
    shifts: AnchorShift[];
};
/** The plain text a text anchor covers on a document, the `quoted` a new thread stores. */
export declare function quotedTextOf(document: DeckDocument, anchor: Omit<Extract<CommentAnchor, {
    kind: 'text';
}>, 'quoted'>): string;
/** How long a tombstoned comment can be restored (SPEC-3 5.3). */
export declare const RESTORE_WINDOW_MS: number;
/** A comment op the reducer refused: the status is what every transport answers. */
export declare class CommentOpError extends Error {
    readonly status: 400 | 403 | 404 | 409;
    readonly code: 'invalid_input' | 'forbidden' | 'not_found' | 'conflict';
    /** The thread as stored, for a 409 (08 3.2). */
    readonly current: Thread | undefined;
    constructor(status: 400 | 403 | 404 | 409, code: 'invalid_input' | 'forbidden' | 'not_found' | 'conflict', message: string, current?: Thread);
}
/**
 * Applies one op to a thread (undefined for `add`) and returns the thread as stored, with
 * `updatedAt` and `revision` set by the caller's counter. Every op commutes or has one winner
 * (5.2): add and reply append (100 replies at most); edit is the author's alone and the later
 * arrival wins; delete is a tombstone that keeps the replies, restore lifts it inside 30 days;
 * resolve, reopen, assign, reassign and done are last writer wins; react and unreact keep a set
 * per emoji keyed by principal; move and shift replace the anchor, move refusing with 409 when
 * `expectedUpdatedAt` no longer matches. No op is refused for a stale base.
 */
export declare function applyCommentOp(thread: Thread | undefined, op: CommentOp, now: string, revision: number): Thread;
/**
 * A thread as a reader sees it (SPEC-3 5.3): a tombstoned comment's body is gone, its slot and
 * the replies stay ("Comment deleted"); tombstoned replies leave the list unless the caller asks
 * for them. The stored file keeps every body for the 30 day restore.
 */
export declare function readableThread(thread: Thread, options?: {
    includeDeleted?: boolean;
}): Thread;
/** The principals a thread names: the authors, the mentions and the assignee. */
export declare function threadParticipants(thread: Thread): string[];
/** True when a thread mentions or is assigned to a principal (comment.list forMe). */
export declare function threadIsFor(thread: Thread, principalId: string): boolean;
