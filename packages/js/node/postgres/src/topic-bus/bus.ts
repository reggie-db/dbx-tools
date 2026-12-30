/**
 * Topic fan-out over PostgreSQL `LISTEN`/`NOTIFY`, for telling every running
 * instance of an app that something happened.
 *
 * The package's `advisory-lock` module is about making sure only ONE connection
 * does a thing; this one is the opposite - EVERY listening session gets every
 * notification. That makes it the right primitive for live UI updates
 * (an SSE stream per browser tab, a cache invalidation, a presence ping) and the
 * wrong one for work distribution: there are no competing consumers, no acks, and
 * no replay.
 *
 * Delivery is best-effort and live. `NOTIFY` reaches sessions that are listening
 * at the moment it commits, so a listener that connects a second later never sees
 * it, and a listener whose connection drops misses everything until the bus
 * reconnects. Use a table or a queue when a subscriber needs durability.
 *
 * ONE CHANNEL, MANY TOPICS. Every bus instance listens on a single Postgres
 * channel (`channel`, default `dbx_tools_topic_bus`) and filters by the
 * envelope's `topic` in-process, so adding a topic costs no connection and no
 * `LISTEN`. The tradeoff is that every listening session decodes every message on
 * the channel; give a genuinely high-volume, unrelated stream its own `channel`
 * rather than a topic.
 *
 * @module
 */

import { hostname } from "node:os";
import {
  object,
  sleep,
  errorMessage,
  toError,
  id,
  parseRecord,
  isSerializableValue,
  firstNonEmpty,
  trimToNull,
} from "@dbx-tools/shared-core";
import type { Notification, PoolClient } from "pg";

import type { PgPoolLike, PgQueryable } from "../advisory-lock.ts";
import {
  TopicMessageSchema,
  type TopicMessage,
  type TopicMetadata,
  type TopicHistoryPage,
  type TopicPersistenceScope,
} from "../contracts.ts";
import { channelName } from "../identity.ts";
import {
  cleanupExpired,
  decodePointer,
  history,
  persistedNotify,
  provisionMessageBusSchema,
  readPointer,
  resolvePersistenceOptions,
  type ResolvedTopicBusPersistenceOptions,
  type TopicBusPersistenceOptions,
} from "../persistence.ts";
import { quotePostgresIdentifier } from "../session.ts";

/**
 * `@dbx-tools/shared-core` owns the JSON-round-trip rule; this alias just keeps the
 * generic signatures below readable. Consumers import the type from shared-core.
 */
type SerializableValue = object.SerializableValue;

/** Channel parts used when a caller names no channel of its own. */
const DEFAULT_CHANNEL = "dbx_tools_topic_bus";
/**
 * Encoded-envelope ceiling. PostgreSQL caps a `NOTIFY` payload at 8000 bytes and
 * fails the statement past that, so the bus rejects the message first with a size
 * it can name. The margin below 8000 covers the server's own accounting.
 */
const MAX_NOTIFY_BYTES = 7_900;
const MIN_RECONNECT_DELAY_MS = 250;
const MAX_RECONNECT_DELAY_MS = 5_000;

/** Native optional-peer module slice, imported lazily and never required. */
type AppKitModule = Pick<typeof import("@databricks/appkit"), "getExecutionContext">;

/**
 * Cached result of the one optional-peer import, resolved to `undefined` when
 * AppKit is not installed. Memoized so a bus in a plain Postgres process pays for
 * the failed resolution once instead of per broadcast.
 */
let appKitModule: Promise<AppKitModule | undefined> | undefined;

/** What a caller supplies to {@link PostgresTopicBus.broadcast}. */
export type TopicPublishInput<TBody extends SerializableValue = SerializableValue> = Pick<
  TopicMessage<TBody>,
  "type" | "body"
> &
  Partial<Pick<TopicMessage, "metadata">> &
  Pick<TopicBusPersistenceOptions, "scope" | "ttl">;

/**
 * Subscriber callback. Invoked once per matching message on the notification
 * connection's callback, so it should not block: a returned promise is awaited
 * only to route a rejection to `onError`, and listeners for one message run
 * concurrently rather than in registration order.
 *
 * `TBody` is unchecked at runtime. The bus guarantees the body is serializable,
 * not that it matches the type parameter, so validate anything a listener
 * branches on.
 */
export type TopicListener<TBody extends SerializableValue = SerializableValue> = (
  message: TopicMessage<TBody>,
) => void | PromiseLike<void>;

/**
 * Resolves metadata at publish time instead of construction time, for context a
 * process learns late or asynchronously - an instance id from a control plane, a
 * discovered address a caller chooses to attach. Called on every broadcast, so
 * memoize anything expensive; a rejection fails the broadcast.
 */
export type TopicMetadataProvider = () => TopicMetadata | PromiseLike<TopicMetadata>;

/** Construction options for {@link PostgresTopicBus}. */
export interface PostgresTopicBusOptions {
  /**
   * What identifies this channel - anything, not just an identifier: a name, an
   * id, a `[env, feature]` pair, a config object. The parts are tokenized into a
   * legal Postgres channel name with a short hash of the originals appended, so
   * the derivation is deterministic and no call site has to sanitize. See
   * {@link PostgresTopicBus.channelName} for the resolved name.
   *
   * One value or many: an array is read as multiple parts
   * ({@link object.OneOrMany}), anything else as a single part. So
   * `["billing", "prod"]` and `"billing_prod"` are different channels, since the
   * hash sees different structure.
   *
   * Every participating process must pass EQUIVALENT parts, since a different
   * spelling hashes to a different channel. Defaults to a shared
   * `dbx_tools_topic_bus` channel.
   */
  channel?: unknown;
  /**
   * Extra context added to every message this bus publishes, either a fixed
   * record or a {@link TopicMetadataProvider} called per broadcast. Overrides
   * automatic machine keys; per-call `metadata` overrides this.
   */
  metadata?: TopicMetadata | TopicMetadataProvider;
  /**
   * Sink for failures that have no caller to throw to: a listener that rejected,
   * a dropped notification connection, a failed reconnect attempt. Defaults to
   * swallowing them, so wire this to a logger in anything long-running.
   */
  onError?: (cause: unknown) => void;
  persist?: boolean | TopicBusPersistenceOptions;
}

/**
 * Drop keys whose value is `undefined`, so an unset environment variable leaves
 * the key ABSENT rather than present-and-null. Absence is what lets caller
 * metadata and later merge layers supply the key instead.
 */
function definedMetadata(values: Record<string, SerializableValue | undefined>): TopicMetadata {
  return Object.fromEntries(
    Object.entries(values).filter((entry): entry is [string, SerializableValue] => {
      return entry[1] !== undefined;
    }),
  );
}

/**
 * Context every message gets for free: which project, host, and deployment
 * published it.
 *
 * Read fresh per broadcast rather than cached, because a long-lived process can
 * be re-parented (a deployment id appearing after boot). Keys that resolve to
 * nothing are omitted.
 *
 * Deliberately NOT included: public/client IP, process id, CPU architecture,
 * runtime name, and runtime version. IPs and pids are noisy, often sensitive,
 * and burn `NOTIFY` payload budget; architecture/runtime are constant per
 * deployment and pay the same cost. A process that wants any of them passes a
 * {@link TopicMetadataProvider} or per-message `metadata`.
 */
function machineMetadata(): TopicMetadata {
  return definedMetadata({
    project:
      firstNonEmpty([
        process.env.DATABRICKS_APP_NAME,
        process.env.DATABRICKS_BUNDLE_NAME,
        process.env.PROJECT_NAME,
        process.env.npm_package_name,
      ]) ?? undefined,
    hostname: hostname(),
    platform: process.platform,
    environment: trimToNull(process.env.NODE_ENV) ?? undefined,
    appName: trimToNull(process.env.DATABRICKS_APP_NAME) ?? undefined,
    deploymentId: trimToNull(process.env.DATABRICKS_APP_DEPLOYMENT_ID) ?? undefined,
    databricksHost: trimToNull(process.env.DATABRICKS_HOST) ?? undefined,
  });
}

/**
 * Identity of the signed-in user on whose behalf this broadcast happens, when the
 * process can tell.
 *
 * `@databricks/appkit` is an OPTIONAL peer, so the import is lazy and a missing
 * module is not an error - this is a plain Postgres package that adds sender
 * identity when it happens to run inside an AppKit app. Outside an active
 * per-request execution context AppKit throws, which means "no user here", so the
 * result is empty metadata rather than a failed broadcast.
 */
async function senderMetadata(): Promise<TopicMetadata> {
  appKitModule ??= import("@databricks/appkit").catch(() => undefined);
  const appkit = await appKitModule;
  if (!appkit) return {};
  try {
    const context = appkit.getExecutionContext();
    if (!("userId" in context)) return {};
    return definedMetadata({
      senderId: trimToNull(context.userId) ?? undefined,
      senderName: trimToNull(context.userName) ?? undefined,
      senderEmail: trimToNull(context.userEmail) ?? undefined,
    });
  } catch {
    return {};
  }
}

/**
 * Parse a `NOTIFY` payload into an envelope, returning `undefined` for anything
 * that is not one.
 *
 * The channel is shared and any Postgres session can `pg_notify` on it, so an
 * unrecognized payload is expected input, not an exception. Publishers run this
 * over their own encoded message too, which is how a body that stringifies but
 * does not round-trip is caught before it ships.
 */
function decode(value: string | undefined): TopicMessage | undefined {
  if (!value) return undefined;
  const parsed = TopicMessageSchema.safeParse(parseRecord(value));
  return parsed.success ? parsed.data : undefined;
}

/**
 * Broadcasts structured messages by topic and delivers them to every process
 * listening on the same channel.
 *
 * CONNECTION SHAPE. Publishing borrows a pooled connection per call, like any
 * other query. Listening cannot: `LISTEN` is session state, so the bus holds ONE
 * dedicated client out of the pool for as long as it has subscribers, no matter
 * how many topics or listeners are registered. Size the pool with that one
 * long-lived checkout in mind.
 *
 * LIFECYCLE. Construction is inert - nothing connects until the first
 * {@link listen} (or an explicit {@link start}). {@link close} is required to give
 * the connection back; a closed bus stays closed and throws on further use rather
 * than silently reconnecting. Register it with the host's shutdown hook.
 *
 * FAILURE HANDLING. A lost notification connection reconnects on its own with
 * bounded backoff while subscribers remain, reporting each failed attempt through
 * `onError`. Messages published during the gap are lost - `NOTIFY` has no replay.
 * A throwing or rejecting listener never affects the publisher or the other
 * listeners; its failure goes to `onError`.
 *
 * Not safe to share one instance across unrelated channels - construct one bus
 * per channel. The channel itself is DERIVED from the `channel` option rather
 * than taken literally; see {@link PostgresTopicBusOptions.channel} and
 * {@link PostgresTopicBus.channelName}.
 */
export class PostgresTopicBus {
  /**
   * The resolved Postgres channel this bus listens and publishes on, derived from
   * the `channel` option. Read it to confirm two processes agree, or to log what a
   * set of parts actually resolved to.
   */
  readonly channelName: string;
  private readonly metadata: TopicMetadata | TopicMetadataProvider | undefined;
  private readonly onError: (cause: unknown) => void;
  private readonly listeners = new Map<string, Set<TopicListener>>();
  private client: PoolClient | undefined;
  private starting: Promise<void> | undefined;
  private reconnecting: Promise<void> | undefined;
  private readonly reconnectAbort = new AbortController();
  private closed = false;
  private readonly persistence?: ResolvedTopicBusPersistenceOptions;
  private provisioning?: Promise<void>;

  constructor(
    private readonly pool: PgPoolLike & PgQueryable,
    options: PostgresTopicBusOptions = {},
  ) {
    this.channelName = channelName(
      options.channel === undefined ? DEFAULT_CHANNEL : options.channel,
    );
    this.metadata = options.metadata;
    this.onError = options.onError ?? (() => undefined);
    this.persistence = options.persist
      ? resolvePersistenceOptions(options.persist === true ? true : options.persist)
      : undefined;
  }

  /**
   * Open the dedicated notification connection and `LISTEN`.
   *
   * Idempotent, and safe to call concurrently - overlapping calls await the same
   * in-flight connect. {@link listen} calls this, so it is only needed to surface
   * a connection problem at startup rather than on first subscribe. Throws if the
   * bus is closed, or if the pool cannot hand out a connection.
   */
  async start(): Promise<void> {
    if (this.client) return;
    if (this.closed) throw new Error("Postgres topic bus is closed");
    this.starting ??= this.connect().finally(() => {
      this.starting = undefined;
    });
    await this.starting;
  }

  /**
   * Publish a message to `topic`, returning the envelope that was sent.
   *
   * Resolves once Postgres has accepted the `NOTIFY`, which says nothing about
   * anyone receiving it: sessions not listening at that moment miss it. Publishing
   * needs no {@link start} and no subscribers.
   *
   * Validation is deliberately front-loaded, since a message that fails on the
   * wire is far harder to diagnose than one rejected at the call: `TypeError` for a
   * blank topic or type, or a body/metadata that would not round-trip through JSON
   * unchanged (`object.isSerializableValue`); `RangeError` when the encoded
   * envelope exceeds the `NOTIFY` payload limit, which the automatic metadata
   * counts against - send a reference and let the receiver fetch the payload.
   * Throws if the bus is closed.
   */
  async broadcast<TBody extends SerializableValue>(
    topic: string,
    input: TopicPublishInput<TBody>,
  ): Promise<TopicMessage<TBody>> {
    if (!topic.trim()) throw new TypeError("Topic must not be empty");
    if (!input.type.trim()) throw new TypeError("Message type must not be empty");
    if (!isSerializableValue(input.metadata ?? {}) || !isSerializableValue(input.body)) {
      throw new TypeError("Message metadata and body must be JSON serializable without coercion");
    }
    if (this.closed) throw new Error("Postgres topic bus is closed");
    const automatic = await this.resolveMetadata();
    const message: TopicMessage<TBody> = {
      id: id(),
      topic,
      type: input.type,
      metadata: { ...automatic, ...input.metadata },
      body: input.body,
      publishedAt: new Date().toISOString(),
    };
    let encoded: string;
    try {
      encoded = JSON.stringify(message);
    } catch (cause) {
      throw new TypeError(`Message must be JSON serializable: ${errorMessage(cause)}`);
    }
    if (!decode(encoded)) {
      throw new TypeError("Message type, metadata, and body must be JSON serializable");
    }
    // Only the envelope payload is bounded by the `NOTIFY` limit. A pointer
    // notification is a fixed handful of bytes, so persistence with
    // `payload: "pointer"` lifts the cap entirely.
    if (
      Buffer.byteLength(encoded, "utf8") > MAX_NOTIFY_BYTES &&
      this.persistence?.payload !== "pointer"
    ) {
      throw new RangeError(`Postgres notification exceeds ${MAX_NOTIFY_BYTES} bytes`);
    }
    if (!this.persistence) {
      await this.pool.query("SELECT pg_notify($1, $2)", [this.channelName, encoded]);
    } else {
      await this.provision(this.persistence);
      const client = await this.pool.connect();
      let releaseError: Error | undefined;
      try {
        await client.query("BEGIN");
        await persistedNotify(
          client,
          this.channelName,
          topic,
          message,
          encoded,
          this.persistence,
          input.scope ?? this.persistence.scope,
          input.ttl ?? this.persistence.ttl,
        );
        await client.query("COMMIT");
      } catch (cause) {
        // Discard a connection that may still be inside the transaction.
        await client.query("ROLLBACK").catch((error: unknown) => {
          releaseError = toError(error);
        });
        throw cause;
      } finally {
        client.release(releaseError);
      }
    }
    return message;
  }

  async history<TBody extends SerializableValue>(
    topic: string,
    options: { after?: string; limit?: number; scope?: TopicPersistenceScope } = {},
  ): Promise<TopicHistoryPage<TBody>> {
    if (!this.persistence) throw new Error("Postgres topic bus persistence is disabled");
    await this.provision(this.persistence);
    return history<TBody>(this.pool, this.channelName, topic, this.persistence, options);
  }

  /** Provision the schema once. A failure is not cached, so the next call retries it. */
  private async provision(persistence: ResolvedTopicBusPersistenceOptions): Promise<void> {
    if (!persistence.provision) return;
    this.provisioning ??= provisionMessageBusSchema(this.pool, persistence).catch(
      (error: unknown) => {
        this.provisioning = undefined;
        throw error;
      },
    );
    await this.provisioning;
  }

  async cleanupExpired(
    options: { scope?: TopicPersistenceScope; limit?: number } = {},
  ): Promise<number> {
    if (!this.persistence) throw new Error("Postgres topic bus persistence is disabled");
    return cleanupExpired(
      this.pool,
      this.persistence,
      options.scope ?? this.persistence.scope,
      options.limit,
    );
  }

  /**
   * Subscribe to `topic`, returning the function that unsubscribes.
   *
   * Connects on first use. Several listeners may share a topic; each is called
   * once per message. Only messages published AFTER this resolves arrive, so
   * subscribe before triggering whatever you expect to observe.
   *
   * The returned function removes just this listener and is safe to call twice.
   * The connection stays open once the last listener leaves - {@link close}
   * releases it - so a bus that subscribes and unsubscribes per request does not
   * churn connections.
   */
  async listen<TBody extends SerializableValue>(
    topic: string,
    listener: TopicListener<TBody>,
  ): Promise<() => Promise<void>> {
    if (!topic.trim()) throw new TypeError("Topic must not be empty");
    await this.start();
    const listeners = this.listeners.get(topic) ?? new Set<TopicListener>();
    listeners.add(listener as TopicListener);
    this.listeners.set(topic, listeners);
    return async () => {
      listeners.delete(listener as TopicListener);
      if (listeners.size === 0) this.listeners.delete(topic);
    };
  }

  /**
   * Build the automatic half of a message's metadata.
   *
   * Precedence, weakest first: machine/process context, then AppKit sender
   * identity, then this bus's configured metadata. The caller's per-message
   * metadata is layered over the result in {@link broadcast}, so the most specific
   * source always wins and nothing here can overwrite an explicit key.
   */
  private async resolveMetadata(): Promise<TopicMetadata> {
    const sender = await senderMetadata();
    const configured =
      typeof this.metadata === "function" ? await this.metadata() : (this.metadata ?? {});
    return { ...machineMetadata(), ...sender, ...configured };
  }

  /**
   * Release the notification connection and stop delivering messages. Idempotent.
   *
   * Cancels any pending reconnect, drops all listeners, then `UNLISTEN`s and
   * returns the client to the pool. A failed `UNLISTEN` is reported to the pool as
   * a release error so the connection is DISCARDED rather than handed to the next
   * caller still subscribed to the channel. Does not throw; the bus stays closed.
   */
  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.reconnectAbort.abort(new Error("Postgres topic bus is closed"));
    await this.starting?.catch(() => undefined);
    await this.reconnecting?.catch(() => undefined);
    const client = this.client;
    this.client = undefined;
    this.listeners.clear();
    if (!client) return;
    client.removeListener("notification", this.handleNotification);
    client.removeListener("error", this.handleClientError);
    let releaseError: Error | undefined;
    try {
      await client.query(`UNLISTEN ${quotePostgresIdentifier(this.channelName)}`);
    } catch (cause) {
      releaseError = toError(cause);
    }
    client.release(releaseError);
  }

  /**
   * Check out one client, attach the handlers, and `LISTEN`.
   *
   * The handlers are attached BEFORE the `LISTEN` round trip so a notification or
   * error arriving mid-setup is not missed. Any failure - including the bus being
   * closed while the connect was in flight - detaches the handlers and releases
   * the client as errored, so a half-configured connection never returns to the
   * pool.
   */
  private async connect(): Promise<void> {
    const client = await this.pool.connect();
    try {
      client.on("notification", this.handleNotification);
      client.on("error", this.handleClientError);
      await client.query(`LISTEN ${quotePostgresIdentifier(this.channelName)}`);
      if (this.closed) throw new Error("Postgres topic bus is closed");
      this.client = client;
    } catch (cause) {
      client.removeListener("notification", this.handleNotification);
      client.removeListener("error", this.handleClientError);
      client.release(toError(cause));
      throw cause;
    }
  }

  /**
   * Route one inbound notification to the topic's listeners.
   *
   * Ignores other channels and undecodable payloads - the channel is shared, so
   * both are ordinary traffic. Listeners are invoked concurrently and their
   * rejections go to `onError`, keeping one slow or broken subscriber from
   * stalling the notification connection.
   */
  private readonly handleNotification = (notification: Notification): void => {
    if (notification.channel !== this.channelName) return;
    const message = decode(notification.payload);
    if (message) {
      this.deliver(message);
      return;
    }
    // `payload: "pointer"` carries only routing and identity, so the envelope has
    // to be read back before anything can be delivered. Only attempted when this
    // bus is configured for persistence; otherwise the payload is foreign traffic
    // on a shared channel and ignored as before.
    const pointer = this.persistence ? decodePointer(notification.payload) : undefined;
    if (!pointer) return;
    if (!this.listeners.has(pointer.topic)) return;
    readPointer(this.pool, this.channelName, pointer, this.persistence!)
      .then((stored) => {
        if (stored) this.deliver(stored);
      })
      .catch(this.onError);
  };

  /** Hand one decoded message to the topic's listeners. */
  private deliver(message: TopicMessage): void {
    for (const listener of this.listeners.get(message.topic) ?? []) {
      Promise.resolve()
        .then(() => listener(message))
        .catch(this.onError);
    }
  }

  /**
   * Handle the notification connection dying, which `pg` reports as an `error`
   * event rather than a rejected query.
   *
   * The client is unusable at this point, so it is detached and released as
   * errored (which discards it) before anything else. Reconnection only starts
   * when there is still someone to deliver to, so an idle or closing bus does not
   * hold a connection open chasing a channel nobody reads.
   */
  private readonly handleClientError = (cause: Error): void => {
    this.onError(cause);
    const client = this.client;
    if (!client) return;
    this.client = undefined;
    client.removeListener("notification", this.handleNotification);
    client.removeListener("error", this.handleClientError);
    client.release(cause);
    if (this.closed || this.listeners.size === 0) return;
    this.reconnecting ??= this.reconnect().finally(() => {
      this.reconnecting = undefined;
    });
  };

  /**
   * Re-establish the notification connection with bounded exponential backoff.
   *
   * The first attempt is immediate, since the common case is a single dropped
   * connection that reconnects at once; subsequent delays double from 250ms up to
   * 5s and stay there. Retries indefinitely rather than giving up, because a Postgres restart
   * or a rotated Lakebase credential is a recoverable outage and a silently dead
   * listener is worse than a noisy one. Stops when the bus closes or the last
   * listener leaves, and reports every failed attempt through `onError`.
   */
  private async reconnect(): Promise<void> {
    let delay = 0;
    while (!this.closed && this.listeners.size > 0) {
      if (delay > 0) {
        try {
          await sleep(delay, this.reconnectAbort.signal);
        } catch {
          return;
        }
      }
      try {
        await this.start();
        return;
      } catch (cause) {
        if (this.closed) return;
        this.onError(cause);
        delay = delay === 0 ? MIN_RECONNECT_DELAY_MS : Math.min(delay * 2, MAX_RECONNECT_DELAY_MS);
      }
    }
  }
}
