/** Immutable filesystem revisions coordinated by transactional Postgres heads. */
import { createHash, randomUUID } from "node:crypto";
import { withAdvisoryTransactionLock, type PgPoolLike } from "@dbx-tools/postgres";
import type { Mutation } from "@dbx-tools/presentation-engine-schema/mutations";
import { applyWrite } from "@dbx-tools/presentation-engine-schema/reduce";
import { validateDocument, type Issue } from "@dbx-tools/presentation-engine-schema/validate";
import { toStableKey } from "@dbx-tools/shared-core";
import {
  PresentationDocumentSchema,
  contracts,
  PresentationMutationResultSchema,
  PresentationMutationSchema,
  PresentationMutationPreviewSchema,
  PresentationFindingSchema,
  PresentationValidationSchema,
  PresentationUndoSchema,
  PresentationReferenceSchema,
  PresentationScopeSchema,
  type PresentationDocument,
  type PresentationMutationResult,
  type PresentationMutationPreview,
  type PresentationFinding,
  type PresentationValidation,
  type PresentationRevision,
} from "@dbx-tools/shared-presentation";
import type { QueryResultRow } from "pg";
import { validatePresentationRuntime, type PresentationRuntime } from "./runtime.ts";

interface HeadRow extends QueryResultRow {
  revision: number;
  path: string;
  digest: string;
}

interface RequestRow extends QueryResultRow {
  digest: string;
  revision: number;
  inverse_path: string | null;
  inverse_digest: string | null;
}

interface CandidateReference {
  path: string;
  digest: string;
  inversePath?: string;
  inverseDigest?: string;
}

interface CandidateRow extends QueryResultRow {
  path: string;
  digest: string;
  inverse_path: string | null;
  inverse_digest: string | null;
  state: "writing" | "ready" | "collecting" | "published";
}

const HEADS = "dbx_presentation_heads";
const REVISIONS = "dbx_presentation_revisions";
const REQUESTS = "dbx_presentation_requests";
const OPERATIONS = "dbx_presentation_operations";
const CANDIDATES = "dbx_presentation_candidates";
const VERSIONS = "dbx_presentation_schema_versions";

function digest(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

function key(namespace: string, scope: string, id: string): readonly string[] {
  return ["presentation", namespace, scope, id];
}

function accepted(id: string, revision: number): PresentationMutationResult {
  return PresentationMutationResultSchema.parse({
    status: "accepted",
    presentation: { id, revision },
  });
}

function findings(issues: readonly Issue[]): PresentationFinding[] {
  return issues.map((issue) =>
    PresentationFindingSchema.parse({
      code: issue.code,
      severity: issue.severity === 3 ? "error" : issue.severity === 2 ? "warning" : "info",
      message: `${issue.file}${issue.pointer}: ${issue.message}`,
      ...(issue.file.startsWith("slides/") && issue.file.endsWith(".json")
        ? { slideId: issue.file.slice(7, -5) }
        : {}),
    }),
  );
}

function requirePublishedAssets(document: PresentationDocument): void {
  if (Object.keys(document.deck.assets).length > 0) {
    throw new TypeError(
      "Presentation assets require authorized byte publication before the document can be accepted.",
    );
  }
}

/** Install additive coordination metadata without storing document or asset bytes in SQL. */
export async function provisionPresentationStore(pool: PgPoolLike): Promise<void> {
  await withAdvisoryTransactionLock(pool, ["presentation", "migration"], async (client) => {
    await client.query(`CREATE TABLE IF NOT EXISTS ${VERSIONS} (version INTEGER PRIMARY KEY)`);
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${HEADS} (namespace TEXT NOT NULL, scope TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, path TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY (namespace, scope, id))`,
    );
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${REVISIONS} (namespace TEXT NOT NULL, scope TEXT NOT NULL, id TEXT NOT NULL, revision INTEGER NOT NULL, path TEXT NOT NULL, digest TEXT NOT NULL, PRIMARY KEY (namespace, scope, id, revision))`,
    );
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${REQUESTS} (namespace TEXT NOT NULL, scope TEXT NOT NULL, id TEXT NOT NULL, request_id UUID NOT NULL, digest TEXT NOT NULL, revision INTEGER NOT NULL, PRIMARY KEY (namespace, scope, id, request_id))`,
    );
    await client.query(
      `INSERT INTO ${VERSIONS} (version) VALUES (1) ON CONFLICT (version) DO NOTHING`,
    );
    await client.query(`ALTER TABLE ${REQUESTS} ADD COLUMN IF NOT EXISTS inverse_path TEXT`);
    await client.query(`ALTER TABLE ${REQUESTS} ADD COLUMN IF NOT EXISTS inverse_digest TEXT`);
    await client.query(
      `INSERT INTO ${VERSIONS} (version) VALUES (2) ON CONFLICT (version) DO NOTHING`,
    );
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${OPERATIONS} (namespace TEXT NOT NULL, scope TEXT NOT NULL, operation_id UUID NOT NULL, request_digest TEXT NOT NULL, workflow_id TEXT, status TEXT NOT NULL, attempt INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (namespace, scope, operation_id))`,
    );
    await client.query(
      `INSERT INTO ${VERSIONS} (version) VALUES (3) ON CONFLICT (version) DO NOTHING`,
    );
    await client.query(
      `CREATE TABLE IF NOT EXISTS ${CANDIDATES} (namespace TEXT NOT NULL, scope TEXT NOT NULL, id TEXT NOT NULL, path TEXT NOT NULL, digest TEXT NOT NULL, inverse_path TEXT, inverse_digest TEXT, state TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL, protected_until TIMESTAMPTZ NOT NULL, PRIMARY KEY (namespace, scope, id, path))`,
    );
    await client.query(
      `INSERT INTO ${VERSIONS} (version) VALUES (4) ON CONFLICT (version) DO NOTHING`,
    );
  });
}

/** Boot-time checks for a durable host; the store itself does not own host lifecycle. */
export async function initializePresentationStore(
  runtime: PresentationRuntime,
): Promise<PresentationStore> {
  validatePresentationRuntime(runtime);
  if (runtime.files.backend === "memory") {
    throw new TypeError("Memory filesystems cannot provide durable presentation content.");
  }
  await runtime.workflowStorage.verifyDurable();
  const path = `presentations/.startup-${randomUUID()}`;
  try {
    await runtime.files.mkdir("presentations", { recursive: true });
    await runtime.files.writeFile(path, "ready", { overwrite: false });
    if (new TextDecoder().decode(await runtime.files.readFile(path)) !== "ready") {
      throw new Error("Presentation filesystem failed its read-after-write check.");
    }
  } finally {
    await runtime.files.deleteFile(path, { force: true });
  }
  await provisionPresentationStore(runtime.pool);
  return new PresentationStore(runtime);
}

/** A host-scoped store; callers cannot supply filesystem roots or change its namespace. */
export class PresentationStore {
  private readonly runtime: PresentationRuntime;

  constructor(runtime: PresentationRuntime) {
    validatePresentationRuntime(runtime);
    this.runtime = runtime;
  }

  private now(): Date {
    return this.runtime.clock?.now() ?? new Date();
  }

  private async head(scope: string, id: string): Promise<HeadRow | undefined> {
    return withAdvisoryTransactionLock(
      this.runtime.pool,
      key(this.runtime.namespace, scope, id),
      async (client) => {
        const result = await client.query<HeadRow>(
          `SELECT revision, path, digest FROM ${HEADS} WHERE namespace = $1 AND scope = $2 AND id = $3`,
          [this.runtime.namespace, scope, id],
        );
        return result.rows[0];
      },
    );
  }

  /** Read an accepted head and verify the referenced bytes before exposing them. */
  async inspect(scopeValue: string, id: string): Promise<PresentationRevision | undefined> {
    const scope = PresentationScopeSchema.parse(scopeValue);
    contracts.PresentationInspectSchema.parse({ id });
    const head = await this.head(scope, id);
    if (!head) return undefined;
    const bytes = await this.runtime.files.readFile(head.path);
    if (bytes.byteLength > this.runtime.limits.maxDocumentBytes) {
      throw new Error("Presentation revision exceeds the configured document limit.");
    }
    const content = new TextDecoder().decode(bytes);
    if (digest(content) !== head.digest) {
      throw new Error("Presentation revision integrity check failed.");
    }
    const document = PresentationDocumentSchema.parse(JSON.parse(content));
    if (document.deck.revision !== head.revision || document.deck.id !== id) {
      throw new Error("Presentation revision reference does not match its document.");
    }
    return contracts.PresentationRevisionSchema.parse({
      presentation: { id, revision: head.revision },
      document,
    });
  }

  private async writeCandidate(
    scope: string,
    id: string,
    document: PresentationDocument,
    inverse?: Mutation[],
  ): Promise<CandidateReference> {
    const content = JSON.stringify(document);
    if (Buffer.byteLength(content) > this.runtime.limits.maxDocumentBytes) {
      throw new TypeError("Presentation document exceeds the configured size limit.");
    }
    const checksum = digest(content);
    const path = `presentations/${digest(`${this.runtime.namespace}:${scope}:${id}`)}/${document.deck.revision}/${randomUUID()}.json`;
    const inverseContent = inverse ? JSON.stringify(inverse) : undefined;
    if (
      inverseContent !== undefined &&
      Buffer.byteLength(inverseContent) > this.runtime.limits.maxDocumentBytes
    ) {
      throw new TypeError("Presentation inverse exceeds the configured document limit.");
    }
    const inversePath = inverseContent ? path.replace(/\.json$/, ".inverse.json") : undefined;
    const inverseDigest = inverseContent ? digest(inverseContent) : undefined;
    const createdAt = this.now();
    const protectedUntil = new Date(createdAt.getTime() + this.runtime.limits.overallDeadlineMs);
    await withAdvisoryTransactionLock(
      this.runtime.pool,
      key(this.runtime.namespace, scope, id),
      (client) =>
        client.query(
          `INSERT INTO ${CANDIDATES} (namespace, scope, id, path, digest, inverse_path, inverse_digest, state, created_at, protected_until) VALUES ($1, $2, $3, $4, $5, $6, $7, 'writing', $8, $9)`,
          [
            this.runtime.namespace,
            scope,
            id,
            path,
            checksum,
            inversePath ?? null,
            inverseDigest ?? null,
            createdAt,
            protectedUntil,
          ],
        ),
    );
    await this.runtime.files.mkdir(path.slice(0, path.lastIndexOf("/")), { recursive: true });
    await this.runtime.files.writeFile(path, content, { overwrite: false });
    const written = await this.runtime.files.readFile(path);
    if (digest(new TextDecoder().decode(written)) !== checksum) {
      throw new Error("Presentation candidate write was incomplete.");
    }
    if (inverseContent && inversePath && inverseDigest) {
      await this.runtime.files.writeFile(inversePath, inverseContent, { overwrite: false });
      if (
        digest(new TextDecoder().decode(await this.runtime.files.readFile(inversePath))) !==
        inverseDigest
      ) {
        throw new Error("Presentation inverse write was incomplete.");
      }
    }
    await withAdvisoryTransactionLock(
      this.runtime.pool,
      key(this.runtime.namespace, scope, id),
      (client) =>
        client.query(
          `UPDATE ${CANDIDATES} SET state = 'ready' WHERE namespace = $1 AND scope = $2 AND id = $3 AND path = $4 AND state = 'writing'`,
          [this.runtime.namespace, scope, id, path],
        ),
    );
    return { path, digest: checksum, inversePath, inverseDigest };
  }

  /** Collect only expired, unreachable candidates after fencing them under the publication lock. */
  async collectUnreachableCandidates(
    scopeValue: string,
    idValue: string,
    graceMs: number,
  ): Promise<number> {
    const scope = PresentationScopeSchema.parse(scopeValue);
    const id = PresentationReferenceSchema.shape.id.parse(idValue);
    if (!Number.isSafeInteger(graceMs) || graceMs < 0) {
      throw new TypeError("Presentation candidate grace period must be a nonnegative integer.");
    }
    const cutoff = new Date(this.now().getTime() - graceMs);
    const candidates = await withAdvisoryTransactionLock(
      this.runtime.pool,
      key(this.runtime.namespace, scope, id),
      async (client) => {
        const result = await client.query<CandidateRow>(
          `SELECT path, digest, inverse_path, inverse_digest, state FROM ${CANDIDATES} c WHERE namespace = $1 AND scope = $2 AND id = $3 AND state IN ('writing', 'ready') AND created_at <= $4 AND protected_until <= $5 AND NOT EXISTS (SELECT 1 FROM ${REVISIONS} r WHERE r.namespace = c.namespace AND r.scope = c.scope AND r.id = c.id AND r.path = c.path)`,
          [this.runtime.namespace, scope, id, cutoff, this.now()],
        );
        for (const candidate of result.rows) {
          await client.query(
            `UPDATE ${CANDIDATES} SET state = 'collecting' WHERE namespace = $1 AND scope = $2 AND id = $3 AND path = $4 AND state IN ('writing', 'ready')`,
            [this.runtime.namespace, scope, id, candidate.path],
          );
        }
        return result.rows;
      },
    );
    for (const candidate of candidates) {
      await this.runtime.files.deleteFile(candidate.path, { force: true });
      if (candidate.inverse_path) {
        await this.runtime.files.deleteFile(candidate.inverse_path, { force: true });
      }
      await withAdvisoryTransactionLock(
        this.runtime.pool,
        key(this.runtime.namespace, scope, id),
        (client) =>
          client.query(
            `DELETE FROM ${CANDIDATES} c WHERE namespace = $1 AND scope = $2 AND id = $3 AND path = $4 AND state = 'collecting' AND NOT EXISTS (SELECT 1 FROM ${REVISIONS} r WHERE r.namespace = c.namespace AND r.scope = c.scope AND r.id = c.id AND r.path = c.path)`,
            [this.runtime.namespace, scope, id, candidate.path],
          ),
      );
    }
    return candidates.length;
  }

  private async acceptedFromRequest(
    scope: string,
    id: string,
    row: RequestRow,
  ): Promise<PresentationMutationResult> {
    if (!row.inverse_path && !row.inverse_digest) return accepted(id, row.revision);
    if (
      !row.inverse_path ||
      !row.inverse_digest ||
      !row.inverse_path.startsWith(
        `presentations/${digest(`${this.runtime.namespace}:${scope}:${id}`)}/`,
      )
    ) {
      throw new Error("Presentation inverse reference is invalid.");
    }
    const bytes = await this.runtime.files.readFile(row.inverse_path);
    if (
      bytes.byteLength > this.runtime.limits.maxDocumentBytes ||
      digest(new TextDecoder().decode(bytes)) !== row.inverse_digest
    ) {
      throw new Error("Presentation inverse integrity check failed.");
    }
    const inverse = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    return PresentationMutationResultSchema.parse({
      status: "accepted",
      presentation: { id, revision: row.revision },
      inverse,
    });
  }

  /** Evaluate a native mutation without writing candidate bytes or advancing the head. */
  async preview(
    scopeValue: string,
    input: unknown,
    author: { kind: "human" | "agent"; name: string },
  ): Promise<PresentationMutationPreview> {
    const scope = PresentationScopeSchema.parse(scopeValue);
    const request = PresentationMutationSchema.parse(input);
    const current = await this.inspect(scope, request.presentation.id);
    if (!current) throw new Error("Presentation not found in the authorized scope.");
    if (current.presentation.revision !== request.presentation.revision) {
      throw new Error(
        `Presentation base revision is stale; current revision is ${current.presentation.revision}.`,
      );
    }
    const result = applyWrite(current.document, {
      baseRevision: request.presentation.revision,
      author,
      mutations: request.mutations,
    });
    if (!result.ok) throw new TypeError(result.message);
    PresentationDocumentSchema.parse(result.document);
    const affectedSlideIds = [
      ...new Set(
        request.mutations.flatMap((mutation) =>
          "slideId" in mutation
            ? [mutation.slideId]
            : mutation.op === "slide.insert"
              ? [mutation.slide.id]
              : [],
        ),
      ),
    ];
    const affectedObjectIds = [
      ...new Set(
        request.mutations.flatMap((mutation) => {
          if ("blockId" in mutation) return [mutation.blockId];
          if (mutation.op === "block.insert") return [mutation.block.id];
          if (mutation.op === "asset.set") return [mutation.asset.id];
          if (mutation.op === "asset.remove") return [mutation.assetId];
          return [];
        }),
      ),
    ];
    return PresentationMutationPreviewSchema.parse({
      base: current.presentation,
      affectedSlideIds,
      affectedObjectIds,
      findings: findings(result.issues),
    });
  }

  /** Recheck the accepted document with the native validator, without a write. */
  async validate(scopeValue: string, id: string): Promise<PresentationValidation> {
    const revision = await this.inspect(scopeValue, id);
    if (!revision) throw new Error("Presentation not found in the authorized scope.");
    return PresentationValidationSchema.parse({
      presentation: revision.presentation,
      findings: findings(validateDocument(revision.document).issues),
    });
  }

  /** Publish a validated initial document once for a host-scoped identifier. */
  async create(
    scopeValue: string,
    requestId: string,
    input: unknown,
  ): Promise<PresentationMutationResult> {
    const scope = PresentationScopeSchema.parse(scopeValue);
    const { document, requestId: request } = contracts.PresentationCreateSchema.parse({
      requestId,
      document: input,
    });
    const id = PresentationReferenceSchema.shape.id.parse(document.deck.id);
    if (document.deck.revision !== 0) {
      throw new TypeError("New presentations must start at revision zero.");
    }
    const validation = validateDocument(document);
    if (!validation.ok) throw new TypeError("The presentation document is invalid.");
    const normalized = PresentationDocumentSchema.parse({
      deck: validation.deck,
      slides: validation.slides,
    });
    requirePublishedAssets(normalized);
    const requestDigest = digest(toStableKey({ kind: "create", document: normalized }));
    const retry = await this.findRequest(scope, id, request, requestDigest);
    if (retry) return retry;
    const candidate = await this.writeCandidate(scope, id, normalized);
    return this.publish(
      scope,
      id,
      request,
      requestDigest,
      null,
      normalized.deck.revision,
      candidate,
    );
  }

  /** Apply native mutations against the current accepted revision, or report a stale base. */
  async apply(
    scopeValue: string,
    input: unknown,
    author: { kind: "human" | "agent"; name: string },
  ): Promise<PresentationMutationResult> {
    const scope = PresentationScopeSchema.parse(scopeValue);
    const request = PresentationMutationSchema.parse(input);
    const { id, revision } = request.presentation;
    const requestDigest = digest(
      toStableKey({ kind: "apply", base: revision, mutations: request.mutations, author }),
    );
    const retry = await this.findRequest(scope, id, request.requestId, requestDigest);
    if (retry) return retry;
    const current = await this.inspect(scope, id);
    if (!current) throw new Error("Presentation not found in the authorized scope.");
    if (current.presentation.revision !== revision) {
      return PresentationMutationResultSchema.parse({
        status: "conflict",
        presentation: current.presentation,
      });
    }
    const result = applyWrite(current.document, {
      baseRevision: revision,
      author,
      mutations: request.mutations,
    });
    if (!result.ok) {
      if (result.code === "conflict") {
        return { status: "conflict", presentation: { id, revision: result.currentRevision } };
      }
      throw new TypeError(result.message);
    }
    const document = PresentationDocumentSchema.parse(result.document);
    requirePublishedAssets(document);
    const candidate = await this.writeCandidate(scope, id, document, result.inverse);
    return PresentationMutationResultSchema.parse(
      await this.publish(
        scope,
        id,
        request.requestId,
        requestDigest,
        revision,
        document.deck.revision,
        candidate,
      ),
    );
  }

  /** Apply the stored native inverse only against the revision produced by its original edit. */
  async undo(
    scopeValue: string,
    input: unknown,
    author: { kind: "human" | "agent"; name: string },
  ): Promise<PresentationMutationResult> {
    const scope = PresentationScopeSchema.parse(scopeValue);
    const request = PresentationUndoSchema.parse(input);
    const { id, revision } = request.presentation;
    const source = await withAdvisoryTransactionLock(
      this.runtime.pool,
      key(this.runtime.namespace, scope, id),
      async (client) => {
        const result = await client.query<RequestRow>(
          `SELECT digest, revision, inverse_path, inverse_digest FROM ${REQUESTS} WHERE namespace = $1 AND scope = $2 AND id = $3 AND request_id = $4`,
          [this.runtime.namespace, scope, id, request.sourceRequestId],
        );
        return result.rows[0];
      },
    );
    if (!source || source.revision !== revision) {
      throw new Error("The source edit does not match the requested accepted revision.");
    }
    const outcome = await this.acceptedFromRequest(scope, id, source);
    if (outcome.status !== "accepted" || !outcome.inverse?.length) {
      throw new Error("The source edit has no supported native inverse.");
    }
    return this.apply(
      scope,
      {
        presentation: request.presentation,
        requestId: request.requestId,
        mutations: outcome.inverse,
      },
      author,
    );
  }

  private async findRequest(
    scope: string,
    id: string,
    requestId: string,
    requestDigest: string,
  ): Promise<PresentationMutationResult | undefined> {
    const previous = await withAdvisoryTransactionLock(
      this.runtime.pool,
      key(this.runtime.namespace, scope, id),
      async (client) => {
        const result = await client.query<RequestRow>(
          `SELECT digest, revision, inverse_path, inverse_digest FROM ${REQUESTS} WHERE namespace = $1 AND scope = $2 AND id = $3 AND request_id = $4`,
          [this.runtime.namespace, scope, id, requestId],
        );
        const row = result.rows[0];
        if (row && row.digest !== requestDigest) {
          throw new Error("Request identifier was reused with a different payload.");
        }
        return row;
      },
    );
    return previous ? this.acceptedFromRequest(scope, id, previous) : undefined;
  }

  private async publish(
    scope: string,
    id: string,
    requestId: string,
    requestDigest: string,
    base: number | null,
    revision: number,
    candidate: CandidateReference,
  ): Promise<PresentationMutationResult> {
    const outcome = await withAdvisoryTransactionLock(
      this.runtime.pool,
      key(this.runtime.namespace, scope, id),
      async (client) => {
        const previous = await client.query<RequestRow>(
          `SELECT digest, revision, inverse_path, inverse_digest FROM ${REQUESTS} WHERE namespace = $1 AND scope = $2 AND id = $3 AND request_id = $4`,
          [this.runtime.namespace, scope, id, requestId],
        );
        if (previous.rows[0]) {
          if (previous.rows[0].digest !== requestDigest) {
            throw new Error("Request identifier was reused with a different payload.");
          }
          return { kind: "accepted" as const, row: previous.rows[0] };
        }
        const current = await client.query<HeadRow>(
          `SELECT revision, path, digest FROM ${HEADS} WHERE namespace = $1 AND scope = $2 AND id = $3`,
          [this.runtime.namespace, scope, id],
        );
        const head = current.rows[0];
        if (base === null ? head !== undefined : head?.revision !== base) {
          if (!head) throw new Error("Presentation head disappeared during publication.");
          return {
            kind: "conflict" as const,
            result: { status: "conflict" as const, presentation: { id, revision: head.revision } },
          };
        }
        const candidateRow = await client.query<CandidateRow>(
          `SELECT path, digest, inverse_path, inverse_digest, state FROM ${CANDIDATES} WHERE namespace = $1 AND scope = $2 AND id = $3 AND path = $4`,
          [this.runtime.namespace, scope, id, candidate.path],
        );
        if (
          candidateRow.rows[0]?.state !== "ready" ||
          candidateRow.rows[0].digest !== candidate.digest
        ) {
          throw new Error("Presentation candidate is not ready for publication.");
        }
        await client.query(
          `INSERT INTO ${REVISIONS} (namespace, scope, id, revision, path, digest) VALUES ($1, $2, $3, $4, $5, $6)`,
          [this.runtime.namespace, scope, id, revision, candidate.path, candidate.digest],
        );
        await client.query(
          `INSERT INTO ${HEADS} (namespace, scope, id, revision, path, digest) VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT (namespace, scope, id) DO UPDATE SET revision = EXCLUDED.revision, path = EXCLUDED.path, digest = EXCLUDED.digest`,
          [this.runtime.namespace, scope, id, revision, candidate.path, candidate.digest],
        );
        await client.query(
          `INSERT INTO ${REQUESTS} (namespace, scope, id, request_id, digest, revision, inverse_path, inverse_digest) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [
            this.runtime.namespace,
            scope,
            id,
            requestId,
            requestDigest,
            revision,
            candidate.inversePath ?? null,
            candidate.inverseDigest ?? null,
          ],
        );
        await client.query(
          `UPDATE ${CANDIDATES} SET state = 'published' WHERE namespace = $1 AND scope = $2 AND id = $3 AND path = $4 AND state = 'ready'`,
          [this.runtime.namespace, scope, id, candidate.path],
        );
        return {
          kind: "accepted" as const,
          row: {
            digest: requestDigest,
            revision,
            inverse_path: candidate.inversePath ?? null,
            inverse_digest: candidate.inverseDigest ?? null,
          } satisfies RequestRow,
        };
      },
    );
    return outcome.kind === "conflict"
      ? outcome.result
      : this.acceptedFromRequest(scope, id, outcome.row);
  }
}
