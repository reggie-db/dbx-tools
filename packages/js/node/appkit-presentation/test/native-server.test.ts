import { describe, expect, it } from "bun:test";
import { once } from "node:events";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startPresentationNativeServer } from "../src/native-server.ts";

async function listen(server: Server, path = "/"): Promise<URL> {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test server address.");
  return new URL(path, `http://127.0.0.1:${address.port}`);
}

async function close(server: Server): Promise<void> {
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
}

describe("presentation native server", () => {
  it("attaches to a healthy external server without owning its lifecycle", async () => {
    const upstream = createServer((request, response) => {
      if (request.url === "/api/presentation/native/health") {
        response.setHeader("content-type", "application/json");
        response.end(
          JSON.stringify({
            name: "dbx-slides-editor",
            protocolVersion: 1,
            identityMode: "proxy",
          }),
        );
        return;
      }
      response.statusCode = 404;
      response.end();
    });
    const url = await listen(upstream, "/api/presentation/native/");
    const directory = await mkdtemp(join(tmpdir(), "presentation-external-"));
    try {
      const server = await startPresentationNativeServer({
        externalUrl: url,
        storageRoot: join(directory, "storage"),
        seedDirectory: join(directory, "seed"),
        source: {
          cwd: directory,
          deckDirectory: join(directory, "seed"),
          editorExecutable: join(directory, "must-not-run"),
        },
      });
      expect(server).toMatchObject({ managed: false, url });
      await server.close();
      expect((await fetch(new URL("health", url))).status).toBe(200);
    } finally {
      await close(upstream);
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("starts the configured managed executable with native storage and stops only its child", async () => {
    const directory = await mkdtemp(join(tmpdir(), "presentation-managed-"));
    const executable = join(directory, "dbx-slides-editor-fixture");
    const argsFile = join(directory, "args.json");
    const stoppedFile = join(directory, "stopped");
    await writeFile(
      executable,
      `#!/usr/bin/env bun
import { writeFile } from "node:fs/promises";
const args = Bun.argv.slice(2);
await writeFile(${JSON.stringify(argsFile)}, JSON.stringify(args));
const basePath = "/";
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  fetch(request) {
    if (new URL(request.url).pathname === basePath + "health") {
      return Response.json({ name: "dbx-slides-editor", protocolVersion: 1, identityMode: "proxy" });
    }
    return new Response("not found", { status: 404 });
  },
});
console.log(JSON.stringify({
  event: "ready",
  protocolVersion: 1,
  url: "http://127.0.0.1:" + server.port + basePath,
  port: server.port,
  identityMode: "proxy",
}));
process.on("SIGTERM", async () => {
  await writeFile(${JSON.stringify(stoppedFile)}, "stopped");
  server.stop(true);
  process.exit(0);
});
await new Promise(() => undefined);
`,
    );
    await chmod(executable, 0o755);
    const storageRoot = join(directory, "users");
    const seedDirectory = join(directory, "seed");
    try {
      const server = await startPresentationNativeServer({
        storageRoot,
        seedDirectory,
        source: { cwd: directory, deckDirectory: seedDirectory, editorExecutable: executable },
      });
      expect(server.managed).toBe(true);
      expect((await fetch(new URL("health", server.url))).status).toBe(200);
      expect(JSON.parse(await readFile(argsFile, "utf8"))).toEqual([
        "--decks",
        storageRoot,
        "--port",
        "0",
        "--trust-proxy-identity",
        "--seed-deck",
        seedDirectory,
      ]);
      await server.close();
      expect(await readFile(stoppedFile, "utf8")).toBe("stopped");
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
