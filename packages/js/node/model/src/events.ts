/**
 * Best-effort, memory-only model event publication.
 *
 * @module
 */

import { randomUUID } from "node:crypto";
import { MODEL_EVENT_VERSION, type ModelEvent, type ModelFailure } from "@dbx-tools/shared-model";

/** Classify failures without publishing raw messages, provider codes, or exception names. */
export function classifyModelFailure(
  status?: number,
  error?: unknown,
): ModelFailure["errorCategory"] {
  if (status === 499 || (error instanceof Error && error.name === "AbortError")) return "cancelled";
  if (error instanceof Error && error.name === "TimeoutError") return "timeout";
  if (error instanceof Error && error.name === "AuthError") return "authentication";
  if (status === 400 || status === 422) return "validation";
  if (status === 401) return "authentication";
  if (status === 403) return "permission";
  if (status === 404) return "not-found";
  if (status === 429) return "rate-limit";
  if (status !== undefined && status >= 400) return "upstream-http";
  return error === undefined ? undefined : "transport";
}

/** Failure class that lets a router move a request to another model. */
export type RouteFailure = Extract<ModelEvent, { type: "route.moved" }>["reason"];

/**
 * Classify an upstream HTTP failure for model failover. `message` is the
 * response body text, needed only for 400 and 403. Anything unclassified is a
 * request error the client must see, not a reason to try another model.
 */
export function classifyRouteFailure(status: number, message = ""): RouteFailure | undefined {
  if (status === 429) return "rate-limit";
  if (status === 403 && /\bEndpoint\b.+\brate limit set to 0\b/i.test(message)) {
    return "rate-limit";
  }
  if (
    status === 400 &&
    /\binput_schema\b.+\b(?:oneOf|allOf|anyOf)\b.+\btop level\b/i.test(message)
  ) {
    return "incompatible";
  }
  if (status === 408) return "timeout";
  if (status === 404 || (status >= 500 && status <= 599)) return "unavailable";
  return undefined;
}

/** In-process event listener. */
export type ModelEventListener = (event: ModelEvent) => void | Promise<void>;
type WithoutEnvelope<Event> = Event extends ModelEvent
  ? Omit<Event, "version" | "instanceId" | "sequence" | "timestamp">
  : never;
type ModelEventInput = WithoutEnvelope<ModelEvent>;

const SUBSCRIBER_QUEUE_LIMIT = 32;

interface EventSubscriber {
  readonly listener: ModelEventListener;
  readonly queue: ModelEvent[];
  closed: boolean;
  closeAfterDrain: boolean;
  scheduled: boolean;
}

type EventDispatch = (callback: () => void) => void;

function dispatchLater(callback: () => void): void {
  setImmediate(callback);
}

/** Process-local event publisher and counters. */
export class ModelEvents {
  private instanceIdValue?: string;
  private sequence = 0;
  private requests = 0;
  private attempts = 0;
  private readonly statuses = new Map<number, number>();
  private readonly subscribers = new Set<EventSubscriber>();

  constructor(
    readonly enabled: boolean,
    private readonly dispatch: EventDispatch = dispatchLater,
  ) {}

  /** Whether an active subscriber currently needs detailed event objects. */
  get hasSubscribers(): boolean {
    return this.enabled && this.subscribers.size > 0;
  }

  /** Count one logical request without allocating a wire event. */
  recordRequest(): void {
    if (this.enabled) this.requests += 1;
  }

  /** Count one upstream attempt without allocating a wire event. */
  recordAttempt(status?: number): void {
    if (!this.enabled) return;
    this.attempts += 1;
    if (status !== undefined) this.statuses.set(status, (this.statuses.get(status) ?? 0) + 1);
  }

  /** Subscribe without persistence or replay; the current snapshot is sent first. */
  subscribe(listener: ModelEventListener): () => void {
    if (!this.enabled) return () => undefined;
    const subscriber: EventSubscriber = {
      listener,
      queue: [],
      closed: false,
      closeAfterDrain: false,
      scheduled: false,
    };
    this.subscribers.add(subscriber);
    this.enqueue(subscriber, this.snapshot());
    return () => this.remove(subscriber);
  }

  /** Publish one event without awaiting subscribers. */
  publish(event: ModelEventInput): ModelEvent | undefined {
    if (!this.hasSubscribers) return;
    const value = this.envelope(event);
    for (const subscriber of this.subscribers) this.enqueue(subscriber, value);
    return value;
  }

  /** Release every listener and queued event on shutdown. */
  close(): void {
    for (const subscriber of this.subscribers) this.remove(subscriber);
  }

  private envelope(event: ModelEventInput): ModelEvent {
    return {
      ...event,
      version: MODEL_EVENT_VERSION,
      instanceId: this.instanceId(),
      sequence: ++this.sequence,
      timestamp: new Date().toISOString(),
    } as ModelEvent;
  }

  private enqueue(subscriber: EventSubscriber, event: ModelEvent): void {
    if (subscriber.closed || subscriber.closeAfterDrain) return;
    if (subscriber.queue.length >= SUBSCRIBER_QUEUE_LIMIT) {
      const dropped = subscriber.queue.length + 1;
      subscriber.queue.length = 0;
      subscriber.queue.push(this.envelope({ type: "gap", dropped }));
      subscriber.closeAfterDrain = true;
    } else {
      subscriber.queue.push(event);
    }
    this.schedule(subscriber);
  }

  private schedule(subscriber: EventSubscriber): void {
    if (subscriber.closed || subscriber.scheduled) return;
    subscriber.scheduled = true;
    this.dispatch(() => this.deliverNext(subscriber));
  }

  private deliverNext(subscriber: EventSubscriber): void {
    if (subscriber.closed) return;
    const event = subscriber.queue.shift();
    if (!event) {
      subscriber.scheduled = false;
      return;
    }
    try {
      const result = subscriber.listener(event);
      if (result && typeof result.then === "function") {
        void Promise.resolve(result).then(
          () => this.completeDelivery(subscriber),
          () => this.remove(subscriber),
        );
        return;
      }
    } catch {
      this.remove(subscriber);
      return;
    }
    this.completeDelivery(subscriber);
  }

  private completeDelivery(subscriber: EventSubscriber): void {
    if (subscriber.closed) return;
    subscriber.scheduled = false;
    if (subscriber.closeAfterDrain && subscriber.queue.length === 0) {
      this.remove(subscriber);
      return;
    }
    if (subscriber.queue.length > 0) this.schedule(subscriber);
  }

  private remove(subscriber: EventSubscriber): void {
    if (subscriber.closed) return;
    subscriber.closed = true;
    subscriber.queue.length = 0;
    this.subscribers.delete(subscriber);
  }

  private instanceId(): string {
    return (this.instanceIdValue ??= randomUUID());
  }

  private snapshot(): ModelEvent {
    return {
      type: "snapshot",
      version: MODEL_EVENT_VERSION,
      instanceId: this.instanceId(),
      sequence: ++this.sequence,
      timestamp: new Date().toISOString(),
      requests: this.requests,
      attempts: this.attempts,
      statuses: Object.fromEntries(
        [...this.statuses.entries()].map(([status, count]) => [String(status), count]),
      ),
    };
  }
}
