/** Scoped durable operation and workflow association metadata. */
import { withAdvisoryTransactionLock, type PgPoolLike } from "@dbx-tools/postgres";
import {
  PresentationOperationReferenceSchema,
  PresentationOperationStatusSchema,
  PresentationScopeSchema,
  type PresentationOperationStatus,
} from "@dbx-tools/shared-presentation";
import type { QueryResultRow } from "pg";

const OPERATIONS = "dbx_presentation_operations";

interface OperationRow extends QueryResultRow {
  request_digest: string;
  workflow_id: string | null;
  status: "pending" | "running" | "succeeded" | "failed" | "cancelled";
  attempt: number;
}

export type PresentationNativeWorkflowState =
  "not-started" | "running" | "succeeded" | "failed" | "cancelled";

/** Native workflow lifecycle callbacks supplied by the Mastra owner. */
export interface PresentationNativeWorkflowLifecycle {
  inspect(workflowId: string): Promise<PresentationNativeWorkflowState>;
  start(workflowId: string): Promise<void>;
}

/** Operation status is keyed by configured namespace and host-authorized caller scope. */
export class PresentationOperationStore {
  constructor(
    private readonly pool: PgPoolLike,
    private readonly namespace: string,
  ) {}

  private key(scope: string, operationId: string): readonly string[] {
    return ["presentation-operation", this.namespace, scope, operationId];
  }

  /** Persist idempotent operation identity before workflow side effects begin. */
  async register(
    scopeValue: string,
    operationIdValue: string,
    requestDigest: string,
  ): Promise<PresentationOperationStatus> {
    const scope = PresentationScopeSchema.parse(scopeValue);
    const { id: operationId } = PresentationOperationReferenceSchema.parse({
      id: operationIdValue,
    });
    if (!/^[0-9a-f]{64}$/.test(requestDigest)) {
      throw new TypeError("Presentation operation request digest must be SHA-256.");
    }
    const row = await withAdvisoryTransactionLock(
      this.pool,
      this.key(scope, operationId),
      async (client) => {
        const existing = await client.query<OperationRow>(
          `SELECT request_digest, workflow_id, status, attempt FROM ${OPERATIONS} WHERE namespace = $1 AND scope = $2 AND operation_id = $3`,
          [this.namespace, scope, operationId],
        );
        if (existing.rows[0]) {
          if (existing.rows[0].request_digest !== requestDigest) {
            throw new Error("Operation identifier was reused with a different payload.");
          }
          return existing.rows[0];
        }
        await client.query(
          `INSERT INTO ${OPERATIONS} (namespace, scope, operation_id, request_digest, workflow_id, status, attempt) VALUES ($1, $2, $3, $4, NULL, 'pending', 0)`,
          [this.namespace, scope, operationId, requestDigest],
        );
        return {
          request_digest: requestDigest,
          workflow_id: null,
          status: "pending" as const,
          attempt: 0,
        } satisfies OperationRow;
      },
    );
    return this.parse(operationId, row);
  }

  /** Read status only inside the current caller scope. */
  async status(
    scopeValue: string,
    operationIdValue: string,
  ): Promise<PresentationOperationStatus | undefined> {
    const scope = PresentationScopeSchema.parse(scopeValue);
    const { id: operationId } = PresentationOperationReferenceSchema.parse({
      id: operationIdValue,
    });
    return withAdvisoryTransactionLock(this.pool, this.key(scope, operationId), async (client) => {
      const result = await client.query<OperationRow>(
        `SELECT request_digest, workflow_id, status, attempt FROM ${OPERATIONS} WHERE namespace = $1 AND scope = $2 AND operation_id = $3`,
        [this.namespace, scope, operationId],
      );
      return result.rows[0] ? this.parse(operationId, result.rows[0]) : undefined;
    });
  }

  /** Persist one stable native workflow id before the caller starts side effects. */
  async ensureWorkflow(
    scopeValue: string,
    operationIdValue: string,
    requestDigest: string,
    createWorkflowId: () => string,
  ): Promise<PresentationOperationStatus> {
    await this.register(scopeValue, operationIdValue, requestDigest);
    const scope = PresentationScopeSchema.parse(scopeValue);
    const { id: operationId } = PresentationOperationReferenceSchema.parse({
      id: operationIdValue,
    });
    const row = await withAdvisoryTransactionLock(
      this.pool,
      this.key(scope, operationId),
      async (client) => {
        const existing = await client.query<OperationRow>(
          `SELECT request_digest, workflow_id, status, attempt FROM ${OPERATIONS} WHERE namespace = $1 AND scope = $2 AND operation_id = $3`,
          [this.namespace, scope, operationId],
        );
        const current = existing.rows[0];
        if (!current) throw new Error("Presentation operation registration disappeared.");
        if (current.request_digest !== requestDigest) {
          throw new Error("Operation identifier was reused with a different payload.");
        }
        if (current.workflow_id) return current;
        const workflowId = createWorkflowId();
        if (!workflowId) throw new TypeError("Native workflow identifier is required.");
        await client.query(
          `UPDATE ${OPERATIONS} SET workflow_id = $4 WHERE namespace = $1 AND scope = $2 AND operation_id = $3 AND workflow_id IS NULL`,
          [this.namespace, scope, operationId, workflowId],
        );
        return { ...current, workflow_id: workflowId };
      },
    );
    return this.parse(operationId, row);
  }

  /** Reconcile one operation on demand through the native workflow lifecycle owner. */
  async reconcile(
    scopeValue: string,
    operationIdValue: string,
    lifecycle: PresentationNativeWorkflowLifecycle,
  ): Promise<PresentationOperationStatus> {
    const current = await this.status(scopeValue, operationIdValue);
    if (!current) throw new Error("Presentation operation was not found.");
    if (!current.workflowId) {
      throw new Error("Presentation operation has no native workflow association.");
    }
    let state = await lifecycle.inspect(current.workflowId);
    if (state === "not-started") {
      await lifecycle.start(current.workflowId);
      state = "running";
    }
    return this.setState(scopeValue, operationIdValue, state);
  }

  private async setState(
    scopeValue: string,
    operationIdValue: string,
    state: Exclude<PresentationNativeWorkflowState, "not-started">,
  ): Promise<PresentationOperationStatus> {
    const scope = PresentationScopeSchema.parse(scopeValue);
    const { id: operationId } = PresentationOperationReferenceSchema.parse({
      id: operationIdValue,
    });
    const row = await withAdvisoryTransactionLock(
      this.pool,
      this.key(scope, operationId),
      async (client) => {
        const existing = await client.query<OperationRow>(
          `SELECT request_digest, workflow_id, status, attempt FROM ${OPERATIONS} WHERE namespace = $1 AND scope = $2 AND operation_id = $3`,
          [this.namespace, scope, operationId],
        );
        const current = existing.rows[0];
        if (!current) throw new Error("Presentation operation was not found.");
        const attempt =
          state === "running" && current.status === "pending"
            ? current.attempt + 1
            : current.attempt;
        await client.query(
          `UPDATE ${OPERATIONS} SET status = $4, attempt = $5 WHERE namespace = $1 AND scope = $2 AND operation_id = $3`,
          [this.namespace, scope, operationId, state, attempt],
        );
        return { ...current, status: state, attempt };
      },
    );
    return this.parse(operationId, row);
  }

  /** Claim the next fenced execution attempt under the operation lock. */
  async beginAttempt(scopeValue: string, operationIdValue: string): Promise<number> {
    const scope = PresentationScopeSchema.parse(scopeValue);
    const { id: operationId } = PresentationOperationReferenceSchema.parse({
      id: operationIdValue,
    });
    return withAdvisoryTransactionLock(this.pool, this.key(scope, operationId), async (client) => {
      const result = await client.query<OperationRow>(
        `SELECT request_digest, workflow_id, status, attempt FROM ${OPERATIONS} WHERE namespace = $1 AND scope = $2 AND operation_id = $3`,
        [this.namespace, scope, operationId],
      );
      const current = result.rows[0];
      if (!current) throw new Error("Presentation operation was not found.");
      if (current.status === "cancelled") throw new Error("Presentation operation is cancelled.");
      const attempt = current.attempt + 1;
      await client.query(
        `UPDATE ${OPERATIONS} SET status = 'running', attempt = $4 WHERE namespace = $1 AND scope = $2 AND operation_id = $3`,
        [this.namespace, scope, operationId, attempt],
      );
      return attempt;
    });
  }

  /** Check publication eligibility against current attempt and cancellation state. */
  async canPublish(
    scopeValue: string,
    operationIdValue: string,
    attempt: number,
  ): Promise<boolean> {
    const status = await this.status(scopeValue, operationIdValue);
    return status?.state === "running" && status.attempt === attempt;
  }

  /** Finish only the current attempt; late workers cannot change terminal state. */
  async finishAttempt(
    scopeValue: string,
    operationIdValue: string,
    attempt: number,
    state: "succeeded" | "failed" | "cancelled",
  ): Promise<boolean> {
    const scope = PresentationScopeSchema.parse(scopeValue);
    const { id: operationId } = PresentationOperationReferenceSchema.parse({
      id: operationIdValue,
    });
    return withAdvisoryTransactionLock(this.pool, this.key(scope, operationId), async (client) => {
      const result = await client.query<OperationRow>(
        `SELECT request_digest, workflow_id, status, attempt FROM ${OPERATIONS} WHERE namespace = $1 AND scope = $2 AND operation_id = $3`,
        [this.namespace, scope, operationId],
      );
      const current = result.rows[0];
      if (!current || current.attempt !== attempt || current.status !== "running") return false;
      await client.query(
        `UPDATE ${OPERATIONS} SET status = $4 WHERE namespace = $1 AND scope = $2 AND operation_id = $3 AND attempt = $5 AND status = 'running'`,
        [this.namespace, scope, operationId, state, attempt],
      );
      return true;
    });
  }

  async cancel(scopeValue: string, operationIdValue: string): Promise<PresentationOperationStatus> {
    const current = await this.status(scopeValue, operationIdValue);
    if (!current) throw new Error("Presentation operation was not found.");
    if (current.state === "succeeded" || current.state === "failed") return current;
    return this.setState(scopeValue, operationIdValue, "cancelled");
  }

  private parse(operationId: string, row: OperationRow): PresentationOperationStatus {
    return PresentationOperationStatusSchema.parse({
      operation: { id: operationId },
      state: row.status,
      attempt: row.attempt,
      ...(row.workflow_id ? { workflowId: row.workflow_id } : {}),
    });
  }
}
