/**
 * Best-effort, memory-only model-gateway event publication.
 *
 * @module
 */

import { randomUUID } from "node:crypto";
import type { ModelGatewayEvent } from "@dbx-tools/shared-model-gateway";

/** In-process event listener. */
export type ModelGatewayEventListener = (event: ModelGatewayEvent) => void | Promise<void>;
type WithoutEnvelope<Event> = Event extends ModelGatewayEvent
  ? Omit<Event, "version" | "instanceId" | "sequence" | "timestamp">
  : never;
type ModelGatewayEventInput = WithoutEnvelope<ModelGatewayEvent>;

/** Process-local event publisher and counters. */
export class ModelGatewayEvents {
  readonly instanceId = randomUUID();
  private sequence = 0;
  private requests = 0;
  private attempts = 0;
  private readonly statuses = new Map<number, number>();
  private readonly listeners = new Set<ModelGatewayEventListener>();

  constructor(readonly enabled: boolean) {}

  /** Subscribe without persistence or replay; the current snapshot is sent first. */
  subscribe(listener: ModelGatewayEventListener): () => void {
    if (!this.enabled) return () => undefined;
    this.listeners.add(listener);
    this.deliver(listener, this.snapshot());
    return () => this.listeners.delete(listener);
  }

  /** Publish one event without awaiting subscribers. */
  publish(event: ModelGatewayEventInput): void {
    if (!this.enabled) return;
    if (event.type === "request.started") this.requests += 1;
    if (event.type === "attempt.completed") {
      this.attempts += 1;
      this.statuses.set(event.status, (this.statuses.get(event.status) ?? 0) + 1);
    }
    const value = {
      ...event,
      version: 1,
      instanceId: this.instanceId,
      sequence: ++this.sequence,
      timestamp: new Date().toISOString(),
    } as ModelGatewayEvent;
    for (const listener of this.listeners) this.deliver(listener, value);
  }

  /** Release every listener on shutdown. */
  close(): void {
    this.listeners.clear();
  }

  private snapshot(): ModelGatewayEvent {
    return {
      type: "snapshot",
      version: 1,
      instanceId: this.instanceId,
      sequence: ++this.sequence,
      timestamp: new Date().toISOString(),
      requests: this.requests,
      attempts: this.attempts,
      statuses: Object.fromEntries(
        [...this.statuses.entries()].map(([status, count]) => [String(status), count]),
      ),
    };
  }

  private deliver(listener: ModelGatewayEventListener, event: ModelGatewayEvent): void {
    try {
      void Promise.resolve(listener(event)).catch(() => undefined);
    } catch {
      // Subscribers are observational and cannot affect inference.
    }
  }
}
