/** Browser-only presentation editor mount identity. */
import { PresentationOpenResultSchema } from "@dbx-tools/shared-presentation";
import type {
  PresentationArtifactManifest,
  PresentationMutation,
  PresentationMutationResult,
  PresentationReference,
  PresentationRevision,
} from "@dbx-tools/shared-presentation";
import { useState } from "react";

type PresentationNativeMutation = PresentationMutation["mutations"][number];

/** Extract a stable reference from a live or historical open-tool result. */
export function presentationReferenceFromToolOutput(
  output: unknown,
): PresentationReference | undefined {
  return PresentationOpenResultSchema.safeParse(output).data?.revision.presentation;
}

/** Fresh identity per live mount, independent of copied browser storage. */
export function usePresentationInstanceId(): string {
  const [instanceId] = useState(() => crypto.randomUUID());
  return instanceId;
}

/** One pending save belongs to one presentation, mount, base revision, and request id. */
export interface PresentationPendingEdit {
  readonly requestId: string;
  readonly baseRevision: number;
  readonly mutations: readonly PresentationNativeMutation[];
}

/** In-memory editor state; it never reads or writes browser storage. */
export interface PresentationEditorSession {
  readonly presentationId: string;
  readonly instanceId: string;
  readonly baseRevision: number;
  readonly disposed: boolean;
  readonly pending: readonly PresentationPendingEdit[];
  readonly undoRequestIds: readonly string[];
  enqueue(
    baseRevision: number,
    mutations: readonly PresentationNativeMutation[],
  ): PresentationPendingEdit;
  acknowledge(requestId: string, acceptedRevision: number): void;
  recordUndo(requestId: string): void;
  reconnect(): string;
  dispose(): void;
}

/** Host operation client injected into the browser editor. */
export interface PresentationEditorClient {
  inspect(id: string): Promise<PresentationRevision | undefined>;
  apply(input: PresentationMutation): Promise<PresentationMutationResult>;
  resolveArtifact(id: string): Promise<PresentationArtifactManifest | undefined>;
}

/** Request-based editor state with explicit conflict preservation and stale-response fencing. */
export class PresentationEditorController {
  readonly session: PresentationEditorSession;
  private requestGeneration = 0;
  private revisionValue: PresentationRevision | undefined;
  private conflictValue: PresentationReference | undefined;
  private errorValue: Error | undefined;

  constructor(
    readonly presentationId: string,
    initialRevision: number,
    private readonly client: PresentationEditorClient,
  ) {
    this.session = createPresentationEditorSession(presentationId, initialRevision);
  }

  get revision(): PresentationRevision | undefined {
    return this.revisionValue;
  }

  get conflict(): PresentationReference | undefined {
    return this.conflictValue;
  }

  get error(): Error | undefined {
    return this.errorValue;
  }

  /** Load or refresh current authorized state; a later request wins. */
  async load(): Promise<PresentationRevision | undefined> {
    const generation = ++this.requestGeneration;
    try {
      const revision = await this.client.inspect(this.presentationId);
      if (this.session.disposed || generation !== this.requestGeneration) return this.revisionValue;
      this.revisionValue = revision;
      this.errorValue = undefined;
      return revision;
    } catch (error) {
      if (!this.session.disposed && generation === this.requestGeneration) {
        this.errorValue = error instanceof Error ? error : new Error(String(error));
      }
      throw error;
    }
  }

  /** Focus refresh uses the same bounded authorized request path as initial loading. */
  refreshOnFocus(): Promise<PresentationRevision | undefined> {
    return this.load();
  }

  /** Save native mutations; conflicts retain the pending edit for explicit reconciliation. */
  async save(
    mutations: readonly PresentationNativeMutation[],
  ): Promise<PresentationMutationResult> {
    const baseRevision = this.revisionValue?.presentation.revision ?? this.session.baseRevision;
    const pending = this.session.enqueue(baseRevision, mutations);
    const result = await this.client.apply({
      presentation: { id: this.presentationId, revision: baseRevision },
      requestId: pending.requestId,
      mutations: [...mutations],
    });
    if (this.session.disposed || !this.session.pending.includes(pending)) return result;
    if (result.status === "conflict") {
      this.conflictValue = result.presentation;
      await this.load();
      return result;
    }
    this.session.acknowledge(pending.requestId, result.presentation.revision);
    this.conflictValue = undefined;
    await this.load();
    return result;
  }

  /** Reauthorize and inspect a durable export reference through the host. */
  resolveArtifact(id: string): Promise<PresentationArtifactManifest | undefined> {
    return this.client.resolveArtifact(id);
  }

  dispose(): void {
    this.requestGeneration += 1;
    this.session.dispose();
  }
}

/** Create fresh state for one live mount; copied session storage cannot influence its identity. */
export function createPresentationEditorSession(
  presentationId: string,
  initialRevision: number,
): PresentationEditorSession {
  const instanceId = crypto.randomUUID();
  let baseRevision = initialRevision;
  let disposed = false;
  const pending: PresentationPendingEdit[] = [];
  const undoRequestIds: string[] = [];
  const requireLive = (): void => {
    if (disposed) throw new Error("Presentation editor session is disposed.");
  };
  return {
    presentationId,
    instanceId,
    get baseRevision() {
      return baseRevision;
    },
    get disposed() {
      return disposed;
    },
    get pending() {
      return pending;
    },
    get undoRequestIds() {
      return undoRequestIds;
    },
    enqueue(revision, mutations) {
      requireLive();
      const edit = {
        requestId: crypto.randomUUID(),
        baseRevision: revision,
        mutations: [...mutations],
      };
      pending.push(edit);
      return edit;
    },
    acknowledge(requestId, acceptedRevision) {
      requireLive();
      const index = pending.findIndex((edit) => edit.requestId === requestId);
      if (index < 0) throw new Error("Pending presentation request was not found.");
      pending.splice(index, 1);
      baseRevision = acceptedRevision;
      undoRequestIds.push(requestId);
    },
    recordUndo(requestId) {
      requireLive();
      undoRequestIds.push(requestId);
    },
    reconnect() {
      requireLive();
      return instanceId;
    },
    dispose() {
      disposed = true;
      pending.splice(0);
      undoRequestIds.splice(0);
    },
  };
}
