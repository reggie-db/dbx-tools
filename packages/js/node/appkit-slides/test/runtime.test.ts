import { afterEach, describe, expect, it, spyOn } from "bun:test";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  SLIDES_CONNECTION_TOKEN_ENV,
  SlidesSidecarOptionsSchema,
  slidesServiceHealthUrl,
} from "@dbx-tools/shared-slides";
import getPort from "get-port";
import { createSlidesSidecar } from "../src/_runtime.ts";

const servers: Server[] = [];
const cleanups: Array<() => Promise<void>> = [];
const fixture = fileURLToPath(new URL("./fixtures/sidecar.ts", import.meta.url));
const token = "runtime-test-secret-never-in-argv";

afterEach(async () => {
  await Promise.all(cleanups.splice(0).map((cleanup) => cleanup()));
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.closeAllConnections();
          server.close(() => resolve());
        }),
    ),
  );
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function inputs(mode = "ready", hold = false) {
  const received = deferred<{ authorization?: string; args: string[]; pid: number }>();
  const release = deferred<void>();
  cleanups.push(async () => release.resolve());
  const server = createServer(async (request, response) => {
    received.resolve({
      authorization: request.headers.authorization,
      args: JSON.parse(String(request.headers["x-fixture-args"])),
      pid: 0,
    });
    if (hold) await release.promise;
    response.end("{}");
  });
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing fixture address.");
  const controller = new AbortController();
  const serviceUrl = new URL(
    `http://127.0.0.1:${await getPort({ host: "127.0.0.1", reserve: true })}/`,
  );
  return {
    received,
    release,
    controller,
    options: {
      config: { cwd: process.cwd(), task: fixture, args: ["--mode", mode] },
      serviceUrl,
      connectionEndpoint: new URL(`http://127.0.0.1:${address.port}/connection`),
      bearerToken: token,
      signal: controller.signal,
    },
  };
}

describe("managed slides runtime", () => {
  it("starts the Bun task on its reserved port and supplies the token only in its environment", async () => {
    const { options, received } = await inputs();
    const result = await createSlidesSidecar(options);
    cleanups.push(() => result.child.shutdown());
    const request = await received.promise;
    expect(request.authorization).toBe(`Bearer ${token}`);
    expect(request.args).toEqual([
      "--mode",
      "ready",
      "--port",
      options.serviceUrl.port,
      "--base-path",
      "",
      "--postgres-connection-endpoint",
      options.connectionEndpoint.href,
      "--postgres-schema",
      SlidesSidecarOptionsSchema.shape.postgresSchema.parse(undefined),
    ]);
    expect(request.args.join(" ")).not.toContain(token);
    expect((await fetch(slidesServiceHealthUrl(options.serviceUrl))).status).toBe(204);
    await result.child.shutdown();
    await result.child;
    expect(result.child.exitCode !== null || result.child.signalCode !== null).toBe(true);
  });

  it("waits for native MCP readiness rather than accepting an available HTTP listener", async () => {
    const { options } = await inputs();
    const entered = deferred<void>();
    const ready = deferred<Response>();
    const fetchNative = globalThis.fetch;
    const readinessUrl = slidesServiceHealthUrl(options.serviceUrl).href;
    let probes = 0;
    const fetchMock = spyOn(globalThis, "fetch").mockImplementation(
      Object.assign(async (...[input, init]: Parameters<typeof fetch>) => {
        if (String(input) !== readinessUrl) return fetchNative(input, init);
        const response = await fetchNative(input, init);
        if (!response.ok) return response;
        await response.body?.cancel();
        probes++;
        entered.resolve();
        return ready.promise;
      }, fetchNative),
    );
    let started = false;
    const starting = createSlidesSidecar(options).then((result) => {
      started = true;
      return result;
    });
    try {
      await entered.promise;
      expect((await fetch(new URL("fixture", options.serviceUrl))).ok).toBe(true);
      expect(started).toBe(false);
      ready.resolve(new Response(null, { status: 204 }));
      const result = await starting;
      cleanups.push(() => result.child.shutdown());
      expect(started).toBe(true);
      expect(probes).toBe(1);
      await result.child.shutdown();
      await result.child;
      expect(probes).toBe(1);
    } finally {
      ready.resolve(new Response(null, { status: 503 }));
      fetchMock.mockRestore();
    }
  });

  it("uses file-backed mode without inheriting broker authentication", async () => {
    const { options } = await inputs();
    const previous = process.env[SLIDES_CONNECTION_TOKEN_ENV];
    process.env[SLIDES_CONNECTION_TOKEN_ENV] = token;
    try {
      const { connectionEndpoint: _endpoint, bearerToken: _token, ...fileOptions } = options;
      const result = await createSlidesSidecar(fileOptions);
      cleanups.push(() => result.child.shutdown());
      const response = await fetch(new URL("/fixture", options.serviceUrl));
      expect(await response.json()).toEqual({
        args: [
          "--mode",
          "ready",
          "--port",
          options.serviceUrl.port,
          "--base-path",
          "",
          "--file-storage-dir",
          join(process.cwd(), ".dbx-tools", "slides"),
        ],
        tokenPresent: false,
      });
    } finally {
      if (previous === undefined) delete process.env[SLIDES_CONNECTION_TOKEN_ENV];
      else process.env[SLIDES_CONNECTION_TOKEN_ENV] = previous;
    }
  });

  it("requires broker endpoint and token together", async () => {
    const { options } = await inputs();
    await expect(createSlidesSidecar({ ...options, bearerToken: undefined })).rejects.toThrow(
      "Slides broker endpoint and token must be supplied together.",
    );
    await expect(
      createSlidesSidecar({ ...options, connectionEndpoint: undefined }),
    ).rejects.toThrow("Slides broker endpoint and token must be supplied together.");
  });

  it("rejects an early child exit without exposing child output or the token", async () => {
    const { options, received } = await inputs("exit");
    const starting = createSlidesSidecar(options);
    await received.promise;
    await expect(starting).rejects.toThrow("Slides sidecar did not become ready.");
  });

  it("cancels a child whose credential request is still pending", async () => {
    const { options, received, release, controller } = await inputs("ready", true);
    const starting = createSlidesSidecar(options);
    const rejection = starting.catch((error: unknown) => error);
    await received.promise;
    controller.abort(new Error(token));
    expect(await rejection).toEqual(new Error("Slides sidecar did not become ready."));
    release.resolve();
  });

  it("does not spawn for an already aborted startup", async () => {
    const { options, controller } = await inputs();
    controller.abort(new Error(token));
    await expect(createSlidesSidecar(options)).rejects.toThrow(
      "Slides sidecar did not become ready.",
    );
  });
});
