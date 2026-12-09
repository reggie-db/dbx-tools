import { parseArgs } from "node:util";
import { SLIDES_CONNECTION_TOKEN_ENV, SLIDES_SERVICE_PATHS } from "@dbx-tools/shared-slides";

const { values } = parseArgs({
  args: process.argv.slice(2),
  options: {
    port: { type: "string" },
    deck: { type: "string" },
    "base-path": { type: "string" },
    "file-storage-dir": { type: "string" },
    "postgres-connection-endpoint": { type: "string" },
    "postgres-schema": { type: "string" },
  },
});
let deck = { id: "file-deck", title: "File storage" };
if (values["postgres-connection-endpoint"]) {
  const result = await fetch(values["postgres-connection-endpoint"], {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env[SLIDES_CONNECTION_TOKEN_ENV]}` },
  });
  if (!result.ok) process.exit(1);
  const connection = (await result.json()) as { host: string; database: string; user: string };
  deck = { id: "app-deck", title: `${connection.host}/${connection.database}/${connection.user}` };
} else if (process.env[SLIDES_CONNECTION_TOKEN_ENV]) {
  // File mode must not inherit stale broker authentication from its parent.
  process.exit(2);
}
const service = Bun.serve({
  hostname: "127.0.0.1",
  port: Number(values.port),
  fetch(request) {
    const path = new URL(request.url).pathname.slice(values["base-path"]?.length ?? 0);
    if (path === SLIDES_SERVICE_PATHS.health) {
      return new Response(null, { status: 204 });
    }
    if (path.startsWith("/api/actions/") && request.method === "GET") {
      return Response.json({
        implemented: true,
        mutates: path.endsWith("slide.skip"),
        input: { type: "object" },
      });
    }
    if (path === "/api/actions/deck.info") {
      return Response.json({ id: deck.id, user: request.headers.get("x-turboslide-user") });
    }
    if (path === "/editor") {
      return Response.json(
        {
          path: new URL(request.url).pathname,
          user: request.headers.get("x-turboslide-user"),
          oauthPresent: request.headers.has("authorization"),
          cookiePresent: request.headers.has("cookie"),
          forwardedPresent: request.headers.has("x-forwarded-access-token"),
          hostPresent: request.headers.has("x-forwarded-host"),
        },
        { headers: { "x-fixture-pid": String(process.pid) } },
      );
    }
    return Response.json([deck]);
  },
});
process.on("SIGTERM", () => {
  service.stop(true);
  process.exit(0);
});
