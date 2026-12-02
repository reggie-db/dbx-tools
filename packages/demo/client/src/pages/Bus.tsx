// The message-bus page: a publisher on the left, every viewer's traffic on the
// right.
//
// The point of the page is what you see with TWO of it open - a second tab, or
// someone else's browser over the tunnel. Both subscribe to the same Postgres
// topic through the `bus-demo` plugin's SSE stream, so a message published in one
// arrives in all of them, tagged `you` or `other`.
//
// It also exercises the structured envelope directly: type, metadata, and body are
// three separate inputs rather than one text box, and the received message renders
// its body next to the merged metadata the server and the bus added.
//
// Delivery is persisted in Lakebase. Each SSE connection receives stored history
// before live fan-out, so reloads and transient reconnects recover recent messages.

import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input,
  ScrollArea,
  cn,
  usePluginClientConfig,
} from "@databricks/appkit-ui/react";
import { errorMessage, id, parseRecord, parse } from "@dbx-tools/shared-core";
import { browserStorage, JsonBlock, readStoredItem, writeStoredItem } from "@dbx-tools/ui/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  BUS_DEMO_PLUGIN_NAME,
  BUS_DEMO_ROUTES,
  BusDemoClientConfigSchema,
  busDemoUrl,
} from "../../../shared/bus-demo.ts";
/**
 * Sentinel distinguishing "the text is not JSON" from a successful parse of the
 * literal `null`, which a fallback of `null` or `undefined` could not.
 */
const INVALID_JSON = Symbol("invalid-json");

/** The server's envelope, mirrored loosely - the page renders it, it does not trust it. */
type BusMessage = {
  id: string;
  topic: string;
  type: string;
  metadata: Record<string, unknown>;
  body: unknown;
  publishedAt: string;
};

type ConnectionState = "connecting" | "connected" | "reconnecting";

/**
 * Read-or-create a value scoped to this TAB.
 *
 * `sessionStorage`, not `localStorage`, on purpose: two tabs of the same browser
 * are two viewers here, and sharing an id would make one tab's messages read as
 * `you` in the other.
 */
function sessionValue(key: string, create: () => string): string {
  const storage = browserStorage("session");
  const current = readStoredItem(key, storage);
  if (current) return current;
  const value = create();
  writeStoredItem(key, value, storage);
  return value;
}

/** Metadata must be a JSON object; anything else is a message the user can act on. */
function parseMetadata(value: string): Record<string, unknown> {
  const parsed = parseRecord(value);
  if (!parsed) {
    throw new TypeError("Metadata must be a JSON object.");
  }
  return parsed;
}

/**
 * Interpret the body box as JSON when it parses and as plain text when it does
 * not, so `{"a":1}`, `42`, and `hello` all send something sensible without a
 * format toggle. Empty input sends an empty string, since the bus rejects
 * `undefined`.
 */
function parseBody(value: string): unknown {
  if (!value.trim()) return "";
  const parsed = parse<unknown | typeof INVALID_JSON>(value, INVALID_JSON);
  return parsed === INVALID_JSON ? value : parsed;
}

/** Pretty-print for display, falling back to `String` for values JSON omits. */
function jsonText(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? String(value);
}

const Bus = () => {
  const busConfig = BusDemoClientConfigSchema.parse(
    usePluginClientConfig<unknown>(BUS_DEMO_PLUGIN_NAME),
  );
  const eventsUrl = busDemoUrl(BUS_DEMO_ROUTES.events, busConfig.basePath);
  const messagesUrl = busDemoUrl(BUS_DEMO_ROUTES.messages, busConfig.basePath);
  const viewerId = useMemo(() => sessionValue("dbx-tools-bus-viewer", () => id()), []);
  const [user, setUser] = useState(() =>
    sessionValue("dbx-tools-bus-user", () => `Viewer ${viewerId.slice(0, 4).toUpperCase()}`),
  );
  const [type, setType] = useState("chat.message");
  const [metadataText, setMetadataText] = useState("{}");
  const [bodyText, setBodyText] = useState("");
  const [messages, setMessages] = useState<BusMessage[]>([]);
  const [connection, setConnection] = useState<ConnectionState>("connecting");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  const endRef = useRef<HTMLDivElement>(null);

  // Keyed by envelope id so a redelivery after a reconnect updates in place instead
  // of appearing twice, and capped so a long-running viewer does not grow forever.
  const mergeMessages = useCallback((incoming: BusMessage[]) => {
    setMessages((current) => {
      const byId = new Map(current.map((message) => [message.id, message]));
      for (const message of incoming) byId.set(message.id, message);
      return [...byId.values()].slice(-200);
    });
  }, []);

  useEffect(() => {
    // `EventSource` reconnects on its own, so `onerror` is a status change rather
    // than a failure. The server replays persisted history before live messages;
    // mergeMessages deduplicates envelopes already seen by this viewer.
    const source = new EventSource(eventsUrl);
    source.onopen = () => setConnection("connected");
    source.onerror = () => setConnection("reconnecting");
    source.addEventListener("ready", () => setConnection("connected"));
    source.onmessage = (event) => {
      const message = parse<BusMessage>(event.data);
      if (message) {
        mergeMessages([message]);
      } else {
        setError("A bus event could not be decoded.");
      }
    };
    return () => source.close();
  }, [eventsUrl, mergeMessages]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user.trim() || !type.trim() || sending) return;
    setSending(true);
    setError(undefined);
    writeStoredItem("dbx-tools-bus-user", user.trim(), browserStorage("session"));
    try {
      const metadata = parseMetadata(metadataText);
      const body = parseBody(bodyText);
      const response = await fetch(messagesUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          viewerId,
          user: user.trim(),
          type: type.trim(),
          metadata,
          body,
        }),
      });
      if (!response.ok) {
        const body = (await response.json().catch(() => undefined)) as
          { error?: string } | undefined;
        throw new Error(body?.error ?? `Send failed (${response.status})`);
      }
      setBodyText("");
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setSending(false);
    }
  };

  const sendOnControlEnter = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (event.ctrlKey && event.key === "Enter") {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    }
  };

  return (
    <div className="mx-auto grid h-full max-w-7xl gap-4 overflow-auto p-4 md:grid-cols-[24rem_1fr] md:overflow-hidden md:p-6">
      <Card className="h-fit">
        <CardHeader>
          <CardTitle>Send to the bus</CardTitle>
          <CardDescription>
            Open this page in another tab or browser. Every viewer listens to the same
            Lakebase-backed topic, and recent messages survive reloads and reconnects.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={send} onKeyDown={sendOnControlEnter}>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Your name</span>
              <Input
                value={user}
                maxLength={80}
                onChange={(event) => setUser(event.target.value)}
                placeholder="Viewer name"
              />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Type</span>
              <Input
                value={type}
                maxLength={120}
                onChange={(event) => setType(event.target.value)}
                placeholder="chat.message"
              />
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Metadata</span>
              <textarea
                className="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring min-h-24 w-full resize-y rounded-md border px-3 py-2 font-mono text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                value={metadataText}
                onChange={(event) => setMetadataText(event.target.value)}
                placeholder='{"priority":"high"}'
                spellCheck={false}
              />
              <span className="text-muted-foreground block text-xs font-normal">
                JSON object. Project, public IP, machine, deployment, request, and viewer context
                are added for keys you leave out; a key you set here wins.
              </span>
            </label>
            <label className="block space-y-1.5 text-sm font-medium">
              <span>Body</span>
              <textarea
                className="border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring min-h-32 w-full resize-y rounded-md border px-3 py-2 font-mono text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2"
                value={bodyText}
                maxLength={5_000}
                onChange={(event) => setBodyText(event.target.value)}
                placeholder='Text, {"structured":"JSON"}, ["arrays"], 42, true, or null'
                spellCheck={false}
              />
            </label>
            <Button className="w-full" type="submit" disabled={sending || !type.trim()}>
              {sending ? "Sending…" : "Publish message"}
            </Button>
            {error ? <p className="text-destructive text-sm">{error}</p> : null}
          </form>
        </CardContent>
      </Card>

      <Card className="flex min-h-[28rem] flex-col overflow-hidden md:min-h-0">
        <CardHeader className="flex-row items-center justify-between gap-3 space-y-0">
          <div>
            <CardTitle>Listener output</CardTitle>
            <CardDescription>
              Persisted history arrives first, followed by live notifications with structured body
              and merged metadata context.
            </CardDescription>
          </div>
          <Badge variant={connection === "connected" ? "default" : "secondary"}>{connection}</Badge>
        </CardHeader>
        <CardContent className="min-h-0 flex-1 p-0">
          <ScrollArea className="h-full px-6 pb-6">
            <div className="space-y-3">
              {messages.length === 0 ? (
                <div className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
                  No messages yet. Publish one here, then watch it appear in every open viewer.
                </div>
              ) : null}
              {messages.map((message) => {
                const mine = message.metadata.viewerId === viewerId;
                const messageUser =
                  typeof message.metadata.user === "string" ? message.metadata.user : "Unknown";
                return (
                  <article
                    key={message.id}
                    className={cn(
                      "rounded-lg border p-3",
                      mine ? "border-primary/40 bg-primary/5 ml-8" : "bg-muted/30 mr-8",
                    )}
                  >
                    <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold">{messageUser}</span>
                      <Badge variant={mine ? "default" : "outline"}>{mine ? "you" : "other"}</Badge>
                      <Badge variant="secondary">{message.type}</Badge>
                      <time className="text-muted-foreground ml-auto">
                        {new Date(message.publishedAt).toLocaleTimeString()}
                      </time>
                    </div>
                    <div className="space-y-3">
                      <div>
                        <div className="text-muted-foreground mb-1 text-xs font-medium uppercase tracking-wide">
                          Body
                        </div>
                        <JsonBlock
                          json={jsonText(message.body)}
                          className="bg-background/70 max-h-64 rounded-md border p-3"
                        />
                      </div>
                      <details>
                        <summary className="text-muted-foreground cursor-pointer text-xs font-medium uppercase tracking-wide">
                          Metadata ({Object.keys(message.metadata).length} keys)
                        </summary>
                        <JsonBlock
                          json={jsonText(message.metadata)}
                          className="bg-background/70 mt-2 max-h-72 rounded-md border p-3"
                        />
                      </details>
                    </div>
                  </article>
                );
              })}
              <div ref={endRef} />
            </div>
          </ScrollArea>
        </CardContent>
      </Card>
    </div>
  );
};

export default Bus;
