import { z } from 'zod';
/** The four roles, weakest first. */
export declare const ROLES: readonly ['viewer', 'commenter', 'editor', 'owner'];
export type Role = (typeof ROLES)[number];
export declare const roleSchema: z.ZodEnum<{
    commenter: "commenter";
    editor: "editor";
    owner: "owner";
    viewer: "viewer";
}>;
/** The roles a grant or a link may carry; the owner is the record's `owner` field. */
export declare const GRANT_ROLES: readonly ['viewer', 'commenter', 'editor'];
export type GrantRole = (typeof GRANT_ROLES)[number];
export declare const grantRoleSchema: z.ZodEnum<{
    commenter: "commenter";
    editor: "editor";
    viewer: "viewer";
}>;
/** The capabilities `authorize()` checks (SPEC-3 6.2). */
export declare const CAPABILITIES: readonly ['read', 'readSkipped', 'readNotes', 'readComments', 'comment', 'write', 'history', 'export', 'exportNotes', 'share', 'settings', 'rename', 'copy', 'trash', 'restore', 'remove', 'publish', 'transfer', 'presence', 'follow'];
export type Capability = (typeof CAPABILITIES)[number];
export declare const capabilitySchema: z.ZodEnum<{
    comment: "comment";
    copy: "copy";
    export: "export";
    exportNotes: "exportNotes";
    follow: "follow";
    history: "history";
    presence: "presence";
    publish: "publish";
    read: "read";
    readComments: "readComments";
    readNotes: "readNotes";
    readSkipped: "readSkipped";
    remove: "remove";
    rename: "rename";
    restore: "restore";
    settings: "settings";
    share: "share";
    transfer: "transfer";
    trash: "trash";
    write: "write";
}>;
/** The scopes of an agent API key (SPEC-3 0.23); a token's rights are its owner's role intersected with them. */
export declare const SCOPES: readonly ['read', 'comment', 'write', 'export', 'share', 'admin'];
export type Scope = (typeof SCOPES)[number];
export declare const scopeSchema: z.ZodEnum<{
    admin: "admin";
    comment: "comment";
    export: "export";
    read: "read";
    share: "share";
    write: "write";
}>;
/** How a decision was reached. */
export declare const VIAS: readonly ['owner', 'grant', 'link', 'open', 'publish', 'admin', 'agent'];
export type Via = (typeof VIAS)[number];
export declare const viaSchema: z.ZodEnum<{
    admin: "admin";
    agent: "agent";
    grant: "grant";
    link: "link";
    open: "open";
    owner: "owner";
    publish: "publish";
}>;
/**
 * The answer of `decide()` and `authorize()` (SPEC-3 6.2, 6.4): the 403 names the capability the
 * body carries (`{ error: 'forbidden', capability }`), the 410 is a revoked publish token
 * ("This presentation is no longer published"). The identity package's `decide()` answers this
 * shape (b3.md decision 10; integrator.md B3 R4).
 */
export type Decision = {
    ok: true;
    role: Role;
    via: Via;
} | {
    ok: false;
    status: 401;
    code: 'unauthorized';
} | {
    ok: false;
    status: 403;
    code: 'forbidden';
    capability?: Capability;
} | {
    ok: false;
    status: 404;
    code: 'not_found';
} | {
    ok: false;
    status: 410;
    code: 'gone';
};
export declare const decisionSchema: z.ZodUnion<readonly [z.ZodObject<{
    ok: z.ZodLiteral<true>;
    role: z.ZodEnum<{
        commenter: "commenter";
        editor: "editor";
        owner: "owner";
        viewer: "viewer";
    }>;
    via: z.ZodEnum<{
        admin: "admin";
        agent: "agent";
        grant: "grant";
        link: "link";
        open: "open";
        owner: "owner";
        publish: "publish";
    }>;
}, z.core.$strict>, z.ZodObject<{
    ok: z.ZodLiteral<false>;
    status: z.ZodLiteral<401>;
    code: z.ZodLiteral<"unauthorized">;
}, z.core.$strict>, z.ZodObject<{
    ok: z.ZodLiteral<false>;
    status: z.ZodLiteral<403>;
    code: z.ZodLiteral<"forbidden">;
    capability: z.ZodOptional<z.ZodEnum<{
        comment: "comment";
        copy: "copy";
        export: "export";
        exportNotes: "exportNotes";
        follow: "follow";
        history: "history";
        presence: "presence";
        publish: "publish";
        read: "read";
        readComments: "readComments";
        readNotes: "readNotes";
        readSkipped: "readSkipped";
        remove: "remove";
        rename: "rename";
        restore: "restore";
        settings: "settings";
        share: "share";
        transfer: "transfer";
        trash: "trash";
        write: "write";
    }>>;
}, z.core.$strict>, z.ZodObject<{
    ok: z.ZodLiteral<false>;
    status: z.ZodLiteral<404>;
    code: z.ZodLiteral<"not_found">;
}, z.core.$strict>, z.ZodObject<{
    ok: z.ZodLiteral<false>;
    status: z.ZodLiteral<410>;
    code: z.ZodLiteral<"gone">;
}, z.core.$strict>]>;
export declare const ACCESS_MODES: readonly ['restricted', 'link', 'open'];
export type AccessMode = (typeof ACCESS_MODES)[number];
export type GeneralAccess = {
    mode: AccessMode;
    role: GrantRole;
};
/** A share link: the hash of its token, never the token (SPEC-3 0.15). */
export type ShareLink = {
    id: string;
    /** `sha256:<hex>` of the 22 base64url character token. */
    hash: string;
    role: GrantRole;
    createdAt: string;
    createdBy: string;
    revokedAt: string | null;
    expiresAt: string | null;
    label?: string;
    useCount?: number;
};
/** The published player's token (SPEC-3 6.4); null when unpublished. */
export type Publish = {
    hash: string;
    publishedAt: string;
    publishedBy: string;
    revokedAt: string | null;
};
/** A grant names a principal or an email, never both live at once (09 1.1). */
export type Grant = {
    principalId: string | null;
    email: string | null;
    role: GrantRole;
    invitedBy: string;
    invitedAt: string;
    acceptedAt: string | null;
    expiresAt: string | null;
    /** The inviter's message, kept until acceptance for the resend path. */
    message?: string;
};
export type AccessRequest = {
    id: string;
    principalId: string | null;
    email: string | null;
    role: GrantRole;
    message?: string;
    askedAt: string;
    respondedAt: string | null;
};
/** How long an unanswered access request stays pending (docs/sharing "A request nobody answers expires after 30 days"). */
export declare const REQUEST_PENDING_MS: number;
/**
 * True while a request waits for an answer: not answered, and asked under 30 days ago. An older
 * one has expired: the dialog no longer lists it, `share.listRequests` leaves it out,
 * `share.respond` refuses it, and it no longer counts against the asker's three open requests,
 * so the person can ask again. `askedAt` that does not parse reads as expired.
 */
export declare function isRequestPending(request: Pick<AccessRequest, 'askedAt' | 'respondedAt'>, now?: number): boolean;
export type PendingOwner = {
    principalId: string | null;
    email: string | null;
    askedAt: string;
    askedBy: string;
};
/** The gear's five switches (SPEC-3 6.5, 0.11, 0.12). */
export type AccessSettings = {
    editorsCanShare: boolean;
    viewersCanDownload: boolean;
    viewersCanSeeComments: boolean;
    showNamesToLinkVisitors: boolean;
    allowHtmlBlocks: boolean;
};
export type AccessRecord = {
    schemaVersion: 1;
    deckId: string;
    /** A principal id, or null for an unowned deck (09 1.4). */
    owner: string | null;
    pendingOwner: PendingOwner | null;
    createdAt: string;
    createdBy: string;
    /** The 22 base64url character segment under `d/<id>/<assetKey>/` on the public store (10 5.2). */
    assetKey: string;
    generalAccess: GeneralAccess;
    links: ShareLink[];
    publish: Publish | null;
    grants: Grant[];
    requests: AccessRequest[];
    settings: AccessSettings;
    /** Counts writes to the record, for `baseRevision` and the 409 shape. */
    revision: number;
};
export declare const DEFAULT_ACCESS_SETTINGS: Readonly<AccessSettings>;
/** A share token: 22 base64url characters, 132 bits (SPEC-3 0.15). */
export declare const SHARE_TOKEN_PATTERN: RegExp;
/** The stored form of a token. */
export declare const TOKEN_HASH_PATTERN: RegExp;
export declare const generalAccessSchema: z.ZodObject<{
    mode: z.ZodEnum<{
        link: "link";
        open: "open";
        restricted: "restricted";
    }>;
    role: z.ZodEnum<{
        commenter: "commenter";
        editor: "editor";
        viewer: "viewer";
    }>;
}, z.core.$strict>;
export declare const shareLinkSchema: z.ZodObject<{
    id: z.ZodString;
    hash: z.ZodString;
    role: z.ZodEnum<{
        commenter: "commenter";
        editor: "editor";
        viewer: "viewer";
    }>;
    createdAt: z.ZodString;
    createdBy: z.ZodString;
    revokedAt: z.ZodNullable<z.ZodString>;
    expiresAt: z.ZodNullable<z.ZodString>;
    label: z.ZodOptional<z.ZodString>;
    useCount: z.ZodOptional<z.ZodNumber>;
}, z.core.$strict>;
export declare const publishSchema: z.ZodObject<{
    hash: z.ZodString;
    publishedAt: z.ZodString;
    publishedBy: z.ZodString;
    revokedAt: z.ZodNullable<z.ZodString>;
}, z.core.$strict>;
export declare const grantSchema: z.ZodObject<{
    principalId: z.ZodNullable<z.ZodString>;
    email: z.ZodNullable<z.ZodEmail>;
    role: z.ZodEnum<{
        commenter: "commenter";
        editor: "editor";
        viewer: "viewer";
    }>;
    invitedBy: z.ZodString;
    invitedAt: z.ZodString;
    acceptedAt: z.ZodNullable<z.ZodString>;
    expiresAt: z.ZodNullable<z.ZodString>;
    message: z.ZodOptional<z.ZodString>;
}, z.core.$strict>;
export declare const accessRequestSchema: z.ZodObject<{
    id: z.ZodString;
    principalId: z.ZodNullable<z.ZodString>;
    email: z.ZodNullable<z.ZodEmail>;
    role: z.ZodEnum<{
        commenter: "commenter";
        editor: "editor";
        viewer: "viewer";
    }>;
    message: z.ZodOptional<z.ZodString>;
    askedAt: z.ZodString;
    respondedAt: z.ZodNullable<z.ZodString>;
}, z.core.$strict>;
export declare const pendingOwnerSchema: z.ZodObject<{
    principalId: z.ZodNullable<z.ZodString>;
    email: z.ZodNullable<z.ZodEmail>;
    askedAt: z.ZodString;
    askedBy: z.ZodString;
}, z.core.$strict>;
export declare const accessSettingsSchema: z.ZodObject<{
    editorsCanShare: z.ZodBoolean;
    viewersCanDownload: z.ZodBoolean;
    viewersCanSeeComments: z.ZodBoolean;
    showNamesToLinkVisitors: z.ZodBoolean;
    allowHtmlBlocks: z.ZodBoolean;
}, z.core.$strict>;
export declare const accessRecordSchema: z.ZodObject<{
    schemaVersion: z.ZodLiteral<1>;
    deckId: z.ZodString;
    owner: z.ZodNullable<z.ZodString>;
    pendingOwner: z.ZodNullable<z.ZodObject<{
        principalId: z.ZodNullable<z.ZodString>;
        email: z.ZodNullable<z.ZodEmail>;
        askedAt: z.ZodString;
        askedBy: z.ZodString;
    }, z.core.$strict>>;
    createdAt: z.ZodString;
    createdBy: z.ZodString;
    assetKey: z.ZodString;
    generalAccess: z.ZodObject<{
        mode: z.ZodEnum<{
            link: "link";
            open: "open";
            restricted: "restricted";
        }>;
        role: z.ZodEnum<{
            commenter: "commenter";
            editor: "editor";
            viewer: "viewer";
        }>;
    }, z.core.$strict>;
    links: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        hash: z.ZodString;
        role: z.ZodEnum<{
            commenter: "commenter";
            editor: "editor";
            viewer: "viewer";
        }>;
        createdAt: z.ZodString;
        createdBy: z.ZodString;
        revokedAt: z.ZodNullable<z.ZodString>;
        expiresAt: z.ZodNullable<z.ZodString>;
        label: z.ZodOptional<z.ZodString>;
        useCount: z.ZodOptional<z.ZodNumber>;
    }, z.core.$strict>>;
    publish: z.ZodNullable<z.ZodObject<{
        hash: z.ZodString;
        publishedAt: z.ZodString;
        publishedBy: z.ZodString;
        revokedAt: z.ZodNullable<z.ZodString>;
    }, z.core.$strict>>;
    grants: z.ZodArray<z.ZodObject<{
        principalId: z.ZodNullable<z.ZodString>;
        email: z.ZodNullable<z.ZodEmail>;
        role: z.ZodEnum<{
            commenter: "commenter";
            editor: "editor";
            viewer: "viewer";
        }>;
        invitedBy: z.ZodString;
        invitedAt: z.ZodString;
        acceptedAt: z.ZodNullable<z.ZodString>;
        expiresAt: z.ZodNullable<z.ZodString>;
        message: z.ZodOptional<z.ZodString>;
    }, z.core.$strict>>;
    requests: z.ZodArray<z.ZodObject<{
        id: z.ZodString;
        principalId: z.ZodNullable<z.ZodString>;
        email: z.ZodNullable<z.ZodEmail>;
        role: z.ZodEnum<{
            commenter: "commenter";
            editor: "editor";
            viewer: "viewer";
        }>;
        message: z.ZodOptional<z.ZodString>;
        askedAt: z.ZodString;
        respondedAt: z.ZodNullable<z.ZodString>;
    }, z.core.$strict>>;
    settings: z.ZodObject<{
        editorsCanShare: z.ZodBoolean;
        viewersCanDownload: z.ZodBoolean;
        viewersCanSeeComments: z.ZodBoolean;
        showNamesToLinkVisitors: z.ZodBoolean;
        allowHtmlBlocks: z.ZodBoolean;
    }, z.core.$strict>;
    revision: z.ZodNumber;
}, z.core.$strict>;
/** Who a share action names: a principal or an email. */
export type GrantWho = {
    principalId: string;
} | {
    email: string;
};
export declare const grantWhoSchema: z.ZodUnion<readonly [z.ZodObject<{
    principalId: z.ZodString;
}, z.core.$strict>, z.ZodObject<{
    email: z.ZodEmail;
}, z.core.$strict>]>;
/**
 * The record a deck with no `access.json` gets in memory (SPEC-3 6.1, 0.14): unowned, open to
 * editing by address, today's behaviour, until someone claims it; `createdBy` names the synthesis.
 */
export declare function synthesizeLegacyRecord(deckId: string, now: string): AccessRecord;
/**
 * The public store segment of a deck written before the migration: the layout v2 migration gives
 * every deck a random key; until then the synthesized record's key is derived from the id so two
 * instances agree without a write. 22 base64url characters from the id's characters padded.
 */
export declare function legacyAssetKey(deckId: string): string;
/**
 * A new deck's asset key (hardening K1#3, DATA-2): 22 base64url characters drawn at random, about
 * 132 bits. The first character is a letter or a digit, so the key is also a plain path segment
 * (packages/store store.ts `ASSET_SEGMENT`). Web Crypto, so the module stays browser safe.
 */
export declare function newAssetKey(): string;
/** True when the record carries a key of its own, not the one derived from the deck id. */
export declare function hasOwnAssetKey(record: Pick<AccessRecord, 'deckId' | 'assetKey'>): boolean;
/**
 * Where a keyed deck's twins live on the public store (hardening K1#3): `d/<id>/<assetKey>/`,
 * followed by the twin's deck relative path (`assets/<file>`), so a page whose asset base is this
 * prefix loads every twin by key, and no twin URL can be derived from the deck id and a file name.
 */
export declare function keyedTwinPrefix(deckId: string, assetKey: string): string;
/** The record of a new deck (SPEC-3 6.1): restricted to its creator. */
export declare function newDeckRecord(deckId: string, owner: string, assetKey: string, now: string): AccessRecord;
/**
 * The capabilities a role holds on a record with the given settings. The owner holds every one;
 * an editor writes, comments, reads comments, shares when `editorsCanShare`, reads history,
 * exports with notes, renames, trashes, restores, publishes; a commenter reads, comments, reads
 * comments, sees skipped slides, exports without notes when download is on; a viewer reads and
 * exports without notes when download is on and reads comments only under the switch. Follow is
 * on editors and owners only; Delete forever and transfer are the owner's. A link visitor holds
 * its link's role; an agent its owner's role intersected with its scopes (`scopedCapabilities`).
 */
export declare function capabilitiesForRole(role: Role, settings: AccessSettings): Set<Capability>;
/** The capabilities an agent token's scopes allow, before the intersection with its owner's role (09 2.1). */
export declare const SCOPE_CAPABILITIES: Readonly<Record<Scope, ReadonlyArray<Capability>>>;
/** An owner's capabilities cut to a token's scopes; transfer and follow never travel on a token. */
export declare function scopedCapabilities(ownerCapabilities: ReadonlySet<Capability>, scopes: ReadonlyArray<Scope>): Set<Capability>;
/** The higher of two roles. */
export declare function maxRole(a: Role, b: Role): Role;
/** True when a link is live now. */
export declare function linkIsLive(link: ShareLink, now: string): boolean;
/** True when a grant is live now. */
export declare function grantIsLive(grant: Grant, now: string): boolean;
/**
 * The answer `share.requestAccess` always gives (SPEC-3 12, 6.8 rule: a refusal never says
 * whether another deck or account exists).
 */
export declare const REQUEST_ACCESS_ANSWER = "If this presentation exists, its owner has been asked.";
/** The kill switches of SPEC-3 8.12 and their default when the flag store is unreachable. */
export declare const FLAG_NAMES: readonly ['realtime', 'presence', 'comments', 'invites', 'email', 'exports', 'uploads', 'renderThumbs', 'materialize', 'htmlBlocks', 'signup', 'readOnly', 'assist'];
export type FlagName = (typeof FLAG_NAMES)[number];
export declare const flagNameSchema: z.ZodEnum<{
    assist: "assist";
    comments: "comments";
    email: "email";
    exports: "exports";
    htmlBlocks: "htmlBlocks";
    invites: "invites";
    materialize: "materialize";
    presence: "presence";
    readOnly: "readOnly";
    realtime: "realtime";
    renderThumbs: "renderThumbs";
    signup: "signup";
    uploads: "uploads";
}>;
/** The value a flag reads when the flag store is unreachable (8.12): realtime off, every other on. */
export declare const FLAG_DEFAULTS: Readonly<Record<FlagName, boolean>>;
