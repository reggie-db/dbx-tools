/**
 * The demo's message-bus page, server side: one Postgres topic shared by every
 * open browser tab.
 *
 * Shows the fan-out shape `@dbx-tools/postgres`'s {@link PostgresTopicBus} exists
 * for. A `POST` persists and broadcasts on the topic, while an SSE stream per
 * viewer replays stored history before forwarding live messages. A message typed
 * in one tab therefore shows up in all of them - and, over the tunnel, in another
 * person's browser - without disappearing when a viewer reconnects or reloads.
 *
 * It is also where the structured envelope earns its keep. The route adds request
 * context (who sent it, from which IP, through which host) as METADATA rather than
 * folding it into the body, so the page can label a message `you` or `other` and
 * show the merged context without the body having to carry a fixed schema.
 *
 * @module
 */

import {
  Plugin,
  lakebase,
  toPlugin,
  type IAppRouter,
  type PluginManifest,
} from "@databricks/appkit";
import { bootTrace, openEventStream, require } from "@dbx-tools/appkit";
import { getPublicIp } from "@dbx-tools/databricks";
import type { TopicMessage, TopicMetadata } from "@dbx-tools/postgres";
import { PostgresTopicBus } from "@dbx-tools/postgres/topic-bus";
import { log, toError, isRecord, isSerializableValue } from "@dbx-tools/shared-core";
import { z } from "zod";

import {
  BUS_DEMO_PLUGIN_NAME,
  BUS_DEMO_ROUTES,
  BusDemoClientConfigSchema,
} from "../shared/bus-demo.ts";

/**
 * The single topic every viewer publishes and subscribes to. A real app would key
 * this per room or per document; one constant is what makes every tab a peer.
 */
const TOPIC = "demo-viewers";
const HISTORY_LIMIT = 200;
const logger = log.logger("demo:bus");

/**
 * Zod refinement narrowing a parsed JSON object to bus metadata. The bus enforces
 * the same rule on broadcast; checking here turns it into a 400 with the rest of
 * the validation errors instead of a 500 from a rejected publish.
 */
function isTopicMetadata(value: unknown): value is TopicMetadata {
  return isRecord(value) && isSerializableValue(value);
}

/** Return whether PostgreSQL is temporarily terminating or rejecting connections. */
function isRecoverablePostgresDisconnect(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.code === "string" &&
    ["57P01", "57P02", "57P03"].includes(value.code)
  );
}

const sendSchema = z.object({
  viewerId: z.string().trim().min(1).max(100),
  user: z.string().trim().min(1).max(80),
  type: z.string().trim().min(1).max(120),
  metadata: z.record(z.string(), z.unknown()).refine(isTopicMetadata).default({}),
  body: z.unknown().refine(isSerializableValue, "Body must be JSON serializable"),
});

let environmentMetadata: Promise<Record<string, string>> | undefined;

/**
 * Context this process can only learn asynchronously, resolved once and reused for
 * every broadcast.
 *
 * The bus fills in `project` and a public IP from the ENVIRONMENT on its own;
 * running locally there is no such variable, so the demo discovers the real
 * outbound IP over the network. That is exactly the case a
 * `TopicMetadataProvider` is for - it is called per broadcast, hence the memoized
 * promise. A failed lookup is logged and omitted rather than failing the publish,
 * since the IP is a nice-to-have label.
 */
function resolveEnvironmentMetadata(): Promise<Record<string, string>> {
  environmentMetadata ??= (async () => {
    const metadata: Record<string, string> = {
      project: process.env.DATABRICKS_APP_NAME?.trim() || "dbx-tools-demo",
    };
    try {
      metadata.publicIp = await getPublicIp();
    } catch (cause) {
      logger.warn("public IP unavailable", { error: toError(cause) });
    }
    return metadata;
  })();
  return environmentMetadata;
}

/**
 * AppKit plugin owning the demo's bus, its send route, and its SSE stream.
 *
 * Construction is deferred to `setup:complete` because the bus needs the sibling
 * native `lakebase` plugin's pool, which does not exist until every plugin has set
 * up. Requests arriving before then get a 503 rather than a crash.
 */
class BusDemoPlugin extends Plugin {
  static manifest = {
    name: BUS_DEMO_PLUGIN_NAME,
    displayName: "Message Bus Demo",
    description: "Broadcasts Postgres topic messages to multiple browser viewers.",
    stability: "beta",
    resources: { required: [], optional: [] },
  } satisfies PluginManifest<typeof BUS_DEMO_PLUGIN_NAME>;

  private bus: PostgresTopicBus | undefined;

  override async setup(): Promise<void> {
    this.context?.onLifecycle("setup:complete", async () => {
      const boot = bootTrace();
      const lake = require(this.context, lakebase, BUS_DEMO_PLUGIN_NAME);
      const bus = new PostgresTopicBus(lake.exports().pool, {
        metadata: resolveEnvironmentMetadata,
        onError: (cause) => {
          const error = toError(cause);
          if (isRecoverablePostgresDisconnect(cause)) {
            logger.warn("topic listener disconnected; reconnecting", { error });
          } else {
            logger.error("topic listener failed", { error });
          }
        },
        persist: { ttl: "7 days" },
      });
      this.bus = bus;
      // The LISTEN connection and the history call (which provisions the
      // persistence schema over the pool) use different connections and neither
      // needs the other's result, so they run together.
      await boot.step("bus-demo: setup:complete", () =>
        Promise.all([
          boot.step("bus-demo: LISTEN", () => bus.start()),
          boot.step("bus-demo: history + schema", () => bus.history(TOPIC, { limit: 1 })),
        ]),
      );
      logger.info("ready", { historyLimit: HISTORY_LIMIT, persistent: true, topic: TOPIC });
    });
  }

  /** Returns the listener connection to the Lakebase pool on app shutdown. */
  async shutdown(): Promise<void> {
    await this.bus?.close();
  }

  override clientConfig() {
    return BusDemoClientConfigSchema.parse({ basePath: `/api/${this.name}` });
  }

  override injectRoutes(router: IAppRouter): void {
    // POST /api/bus-demo/messages - persist one message and notify every viewer.
    this.route(router, {
      name: "send",
      method: "post",
      path: BUS_DEMO_ROUTES.messages,
      handler: async (req, res) => {
        const bus = this.requireBus(res);
        if (!bus) return;
        const parsed = sendSchema.safeParse(req.body);
        if (!parsed.success) {
          res.status(400).json({ error: "Enter a user name and message." });
          return;
        }
        const forwardedFor = req.get("x-forwarded-for")?.split(",")[0]?.trim();
        const message = await bus.broadcast(TOPIC, {
          type: parsed.data.type,
          // Request context first so the caller's own `metadata` can override any
          // of it, matching how the bus layers automatic context under the
          // caller's. `viewerId` is what lets the page tell your messages from
          // everyone else's.
          metadata: {
            viewerId: parsed.data.viewerId,
            user: parsed.data.user,
            clientIp: forwardedFor || req.ip || req.socket.remoteAddress || "unknown",
            userAgent: req.get("user-agent") ?? "unknown",
            host: req.get("host") ?? "unknown",
            ...parsed.data.metadata,
          },
          body: parsed.data.body,
        });
        res.status(202).json(message);
      },
    });

    // GET /api/bus-demo/events - one SSE stream per open viewer. Subscribe before
    // reading history and buffer live notifications until replay completes; doing
    // those in the opposite order leaves a gap where a committed message can be
    // missed. Envelope ids deduplicate messages present in both the history query
    // and the live buffer.
    this.route(router, {
      name: "events",
      method: "get",
      path: BUS_DEMO_ROUTES.events,
      handler: async (_req, res) => {
        const bus = this.requireBus(res);
        if (!bus) return;
        const signal = openEventStream(res);
        let unsubscribe: Awaited<ReturnType<PostgresTopicBus["listen"]>> | undefined;
        let heartbeat: ReturnType<typeof setInterval> | undefined;
        let closed = false;
        const cleanup = () => {
          if (closed) return;
          closed = true;
          if (heartbeat) clearInterval(heartbeat);
          const stop = unsubscribe;
          unsubscribe = undefined;
          if (stop) {
            void Promise.resolve()
              .then(stop)
              .catch((error: unknown) =>
                logger.warn("topic unsubscribe failed", { error: toError(error) }),
              );
          }
          if (!res.destroyed && !res.writableEnded) res.end();
        };
        signal.addEventListener("abort", cleanup, { once: true });
        if (signal.aborted) {
          cleanup();
          return;
        }

        const writeMessage = (message: TopicMessage) => {
          if (!closed) {
            res.write(`id: ${message.id}\nevent: message\ndata: ${JSON.stringify(message)}\n\n`);
          }
        };
        const buffered: TopicMessage[] = [];
        let replaying = true;
        try {
          const stop = await bus.listen(TOPIC, (message) => {
            if (closed) return;
            if (replaying) buffered.push(message);
            else writeMessage(message);
          });
          if (closed) {
            await stop();
            return;
          }
          unsubscribe = stop;
          const history = await bus.history(TOPIC, { limit: HISTORY_LIMIT });
          if (closed) return;
          const replayed = new Set(history.messages.map(({ message }) => message.id));
          for (const { message } of history.messages) writeMessage(message);
          replaying = false;
          for (const message of buffered) {
            if (!replayed.has(message.id)) writeMessage(message);
          }
          buffered.length = 0;
          res.write(`event: ready\ndata: ${JSON.stringify({ topic: TOPIC })}\n\n`);

          heartbeat = setInterval(() => {
            if (!closed) res.write(": heartbeat\n\n");
          }, 15_000);
        } catch (error) {
          cleanup();
          throw error;
        }
      },
    });
  }

  /**
   * The bus or a 503. Covers the window between the server accepting connections
   * and `setup:complete` building the bus, which a page loaded during a restart
   * will hit.
   */
  private requireBus(res: { status(code: number): { json(body: unknown): unknown } }) {
    if (this.bus) return this.bus;
    res.status(503).json({ error: "Message bus is still starting." });
    return undefined;
  }
}

/** The `bus-demo` plugin factory, added to the demo server's plugin list. */
export const busDemo = toPlugin(BusDemoPlugin);
