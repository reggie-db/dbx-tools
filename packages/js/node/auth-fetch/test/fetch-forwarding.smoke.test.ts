import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import {
  AITR_APP,
  AWS_WORKSPACE,
  PROFILES,
  dependencies,
  fakeCredentials,
  recordingFetch,
} from "./fetch-helpers.ts";
import { DatabricksFetchRejectedError, createDatabricksFetch } from "../src/databricks-fetch.ts";
import { decide } from "../src/decide.ts";
import { credentialedHeaders } from "../src/forward.ts";
import { createDatabricksFetchHandler } from "../src/handler.ts";
import { createDatabricksFetchRuntime } from "../src/runtime.ts";
import { startAuthProxyServer } from "../src/server/proxy-server.ts";
import { UpstreamVerificationError, verifyUpstreams } from "../src/verify.ts";

const AWS_HOST = new URL(AWS_WORKSPACE).host;
const APP_HOST = new URL(AITR_APP).host;

describe("createDatabricksFetch", () => {
  it("accepts native URL inputs without requiring Request URL overloads", async () => {
    const { fetcher, seen } = recordingFetch();
    await createDatabricksFetch({}, dependencies(fetcher))(new URL(`${AWS_WORKSPACE}/api`));
    assert.equal(seen[0]?.url, `${AWS_WORKSPACE}/api`);
    assert.equal(seen[0]?.headers.get("authorization"), "Bearer aws-1");
  });

  for (const status of [301, 302, 303]) {
    it(`removes the POST body and body headers on ${status}`, async () => {
      const { fetcher, seen } = recordingFetch((_request, index) =>
        index === 0
          ? new Response(null, { status, headers: { location: "/destination" } })
          : new Response("ok"),
      );
      await createDatabricksFetch({}, dependencies(fetcher))(`${AWS_WORKSPACE}/start`, {
        method: "post",
        body: "private payload",
        headers: { "content-type": "text/plain", "content-language": "en" },
      });
      assert.equal(seen[0]?.method, "POST");
      assert.equal(seen[1]?.method, "GET");
      assert.equal(seen[1]?.body, undefined);
      assert.equal(seen[1]?.headers.has("content-type"), false);
      assert.equal(seen[1]?.headers.has("content-language"), false);
    });
  }

  it("preserves HEAD on a 303 redirect", async () => {
    const { fetcher, seen } = recordingFetch((_request, index) =>
      index === 0
        ? new Response(null, { status: 303, headers: { location: "/destination" } })
        : new Response(null),
    );
    await createDatabricksFetch({}, dependencies(fetcher))(`${AWS_WORKSPACE}/start`, {
      method: "HEAD",
    });
    assert.deepEqual(
      seen.map(({ method }) => method),
      ["HEAD", "HEAD"],
    );
  });

  it("rejects redirect:error before making another request and cancels its body", async () => {
    let calls = 0;
    let cancelled = false;
    const fetcher: typeof globalThis.fetch = Object.assign(
      async () => {
        calls += 1;
        return new Response(
          new ReadableStream({
            cancel: () => {
              cancelled = true;
            },
          }),
          {
            status: 302,
            headers: { location: "/destination" },
          },
        );
      },
      { preconnect: globalThis.fetch.preconnect },
    );
    const request = new Request(`${AWS_WORKSPACE}/start`, { redirect: "error" });
    await assert.rejects(createDatabricksFetch({}, dependencies(fetcher))(request), /Redirects/);
    assert.equal(calls, 1);
    assert.equal(cancelled, true);
  });

  it("forwards the source Request signal and honors an explicit override", async () => {
    const source = new AbortController();
    const override = new AbortController();
    const signals: Array<RequestInit["signal"]> = [];
    const fetcher: typeof globalThis.fetch = Object.assign(
      async (_input: unknown, init?: RequestInit) => {
        signals.push(init?.signal);
        return new Response("ok");
      },
      { preconnect: globalThis.fetch.preconnect },
    );
    const authFetch = createDatabricksFetch({}, dependencies(fetcher));
    const request = new Request(`${AWS_WORKSPACE}/api`, { signal: source.signal });
    await authFetch(request);
    await authFetch(request, { signal: override.signal });
    source.abort();
    assert.equal(signals[0]?.aborted, true);
    assert.equal(signals[1]?.aborted, false);
    override.abort();
    assert.equal(signals[1]?.aborted, true);
  });

  it("injects the matched profile's credential", async () => {
    const { fetcher, seen } = recordingFetch();
    const authFetch = createDatabricksFetch({}, dependencies(fetcher));
    const response = await authFetch(`${AWS_WORKSPACE}/api/2.0/clusters/list`);
    assert.equal(await response.text(), "ok");
    assert.equal(seen[0]?.headers.get("authorization"), "Bearer aws-1");
  });

  it("preserves a caller token without minting or retrying", async () => {
    const credentials = fakeCredentials();
    const { fetcher, seen } = recordingFetch(() => new Response(null, { status: 401 }));
    const authFetch = createDatabricksFetch({}, dependencies(fetcher, credentials));
    const response = await authFetch(`${AWS_WORKSPACE}/api`, {
      headers: { authorization: "Bearer caller" },
    });
    assert.equal(response.status, 401);
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.headers.get("authorization"), "Bearer caller");
    assert.deepEqual(credentials.minted, []);
  });

  it("replaces the caller token under the replace policy", async () => {
    const { fetcher, seen } = recordingFetch();
    const authFetch = createDatabricksFetch({ policy: "replace" }, dependencies(fetcher));
    await authFetch(`${AWS_WORKSPACE}/api`, { headers: { authorization: "Bearer caller" } });
    assert.equal(seen[0]?.headers.get("authorization"), "Bearer aws-1");
  });

  it("refreshes once after an injected credential is rejected", async () => {
    const { fetcher, seen } = recordingFetch((_request, index) =>
      index === 0 ? new Response(null, { status: 401 }) : new Response("ok"),
    );
    const authFetch = createDatabricksFetch({}, dependencies(fetcher));
    const response = await authFetch(`${AWS_WORKSPACE}/api`);
    assert.equal(response.status, 200);
    assert.deepEqual(
      seen.map((request) => request.headers.get("authorization")),
      ["Bearer aws-1", "Bearer aws-11"],
    );
  });

  it("drops credentials when a redirect leaves the origin", async () => {
    const { fetcher, seen } = recordingFetch((request) =>
      request.url.startsWith(AWS_WORKSPACE)
        ? new Response(null, {
            status: 302,
            headers: { location: "https://login.microsoftonline.com/authorize" },
          })
        : new Response("idp"),
    );
    const authFetch = createDatabricksFetch({}, dependencies(fetcher));
    const response = await authFetch(`${AWS_WORKSPACE}/login`);
    assert.equal(await response.text(), "idp");
    assert.equal(seen[1]?.url, "https://login.microsoftonline.com/authorize");
    assert.equal(seen[1]?.headers.has("authorization"), false);
  });

  it("refuses to send credentials to a foreign host", async () => {
    const { fetcher, seen } = recordingFetch();
    const authFetch = createDatabricksFetch({}, dependencies(fetcher));
    await assert.rejects(authFetch("https://example.com/"), DatabricksFetchRejectedError);
    assert.equal(seen.length, 0);
  });

  it("resolves relative URLs against the static upstream", async () => {
    const { fetcher, seen } = recordingFetch();
    const authFetch = createDatabricksFetch(
      { upstream: AITR_APP, profile: "FEVM-AI-TRANSFORMATION" },
      dependencies(fetcher),
    );
    await authFetch("/api/whoami");
    assert.equal(seen[0]?.url, `${AITR_APP}/api/whoami`);
    assert.equal(seen[0]?.headers.get("authorization"), "Bearer FEVM-AI-TRANSFORMATION-1");
  });
});

describe("createDatabricksFetchHandler", () => {
  it("forwards System One unchanged using ambient user auth among same-host profiles", async () => {
    const base = PROFILES[0]!;
    const payload = {
      model: "system.ai.openjev-qwen35-4b",
      state: { request: "Which of these is a colour: blue or table?" },
      questions: {
        probe: {
          type: "choice",
          instructions: "Pick the word that names a colour.",
          criteria: { blue: "A colour.", table: "A piece of furniture." },
        },
      },
    };
    const result = { answers: { probe: { choice: "blue", confidence: 0.99 } } };
    const { fetcher, seen } = recordingFetch(() => Response.json(result));
    const credentials = fakeCredentials();
    const handler = createDatabricksFetchHandler(
      {},
      {
        fetcher,
        credentials,
        profiles: () => [
          { ...base, name: "machine", authType: "oauth-m2m" },
          { ...base, name: "DEFAULT", authType: "pat" },
          { ...base, name: "user" },
          { ...base, name: "gateway-pat", authType: "pat" },
        ],
      },
    );
    const path = "/ai-gateway/typesafe/v1/systemone";
    const response = await handler(
      new Request(`http://127.0.0.1:4001/${AWS_HOST}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(payload),
      }),
      { remoteAddress: "127.0.0.1" },
    );
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), result);
    assert.equal(seen[0]?.url, `${AWS_WORKSPACE}${path}`);
    assert.equal(seen[0]?.method, "POST");
    assert.equal(seen[0]?.body, JSON.stringify(payload));
    assert.equal(seen[0]?.headers.get("authorization"), "Bearer user-1");
    assert.deepEqual(credentials.minted, ["user"]);
  });

  it("forwards path-host requests with credentials and the body", async () => {
    const { fetcher, seen } = recordingFetch();
    const handler = createDatabricksFetchHandler({}, dependencies(fetcher));
    const response = await handler(
      new Request(`http://127.0.0.1:3333/${AWS_HOST}/serving-endpoints/chat/completions?x=1`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ model: "m" }),
      }),
      { remoteAddress: "127.0.0.1" },
    );
    assert.equal(response.status, 200);
    assert.equal(seen[0]?.url, `${AWS_WORKSPACE}/serving-endpoints/chat/completions?x=1`);
    assert.equal(seen[0]?.headers.get("authorization"), "Bearer aws-1");
    assert.equal(seen[0]?.headers.has("host"), false);
    assert.equal(seen[0]?.body, JSON.stringify({ model: "m" }));
  });

  it("rewrites redirects under the path-host prefix", async () => {
    const locations = [
      [`${AWS_WORKSPACE}/login?next=/app`, `/${AWS_HOST}/login?next=/app`],
      ["/relative", `/${AWS_HOST}/relative`],
      [`${AITR_APP}/home`, `/${APP_HOST}/home`],
      ["https://login.microsoftonline.com/x", "https://login.microsoftonline.com/x"],
    ];
    for (const [location, expected] of locations) {
      const { fetcher } = recordingFetch(
        () => new Response(null, { status: 302, headers: { location: location! } }),
      );
      const handler = createDatabricksFetchHandler({}, dependencies(fetcher));
      const response = await handler(new Request(`http://127.0.0.1:3333/${AWS_HOST}/start`), {
        remoteAddress: "127.0.0.1",
      });
      assert.equal(response.headers.get("location"), expected, location);
    }
  });

  it("removes decoded-body headers from upstream responses", async () => {
    const { fetcher } = recordingFetch(
      () =>
        new Response("plain", {
          headers: { "content-encoding": "gzip", "content-length": "99", "x-keep": "1" },
        }),
    );
    const handler = createDatabricksFetchHandler({}, dependencies(fetcher));
    const response = await handler(new Request(`http://127.0.0.1:3333/${AWS_HOST}/x`), {
      remoteAddress: "127.0.0.1",
    });
    assert.equal(response.headers.has("content-encoding"), false);
    assert.equal(response.headers.get("x-keep"), "1");
  });

  it("streams server-sent events as they arrive", async () => {
    let push: (chunk: string) => void = () => undefined;
    let finish: () => void = () => undefined;
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        const encoder = new TextEncoder();
        push = (chunk) => controller.enqueue(encoder.encode(chunk));
        finish = () => controller.close();
      },
    });
    const { fetcher } = recordingFetch(
      () => new Response(body, { headers: { "content-type": "text/event-stream" } }),
    );
    const handler = createDatabricksFetchHandler({}, dependencies(fetcher));
    const response = await handler(new Request(`http://127.0.0.1:3333/${AWS_HOST}/stream`), {
      remoteAddress: "127.0.0.1",
    });
    const reader = response.body!.getReader();
    push("data: one\n\n");
    const first = await reader.read();
    assert.equal(new TextDecoder().decode(first.value), "data: one\n\n");
    push("data: two\n\n");
    const second = await reader.read();
    assert.equal(new TextDecoder().decode(second.value), "data: two\n\n");
    finish();
    assert.equal((await reader.read()).done, true);
  });

  it("propagates client aborts to the upstream request", async () => {
    let upstreamSignal: AbortSignal | undefined;
    const fetcher = (async (_input: unknown, init?: RequestInit) => {
      upstreamSignal = init?.signal ?? undefined;
      return new Response("ok");
    }) as typeof globalThis.fetch;
    const controller = new AbortController();
    const handler = createDatabricksFetchHandler({}, dependencies(fetcher));
    await handler(
      new Request(`http://127.0.0.1:3333/${AWS_HOST}/x`, { signal: controller.signal }),
      { remoteAddress: "127.0.0.1" },
    );
    controller.abort();
    assert.equal(upstreamSignal?.aborted, true);
  });

  it("requires the bearer token off loopback and never forwards it", async () => {
    const { fetcher, seen } = recordingFetch();
    const handler = createDatabricksFetchHandler(
      { listen: "0.0.0.0:3333", bearerToken: "proxy-secret" },
      dependencies(fetcher),
    );
    const denied = await handler(new Request(`http://proxy:3333/${AWS_HOST}/x`), {
      remoteAddress: "10.0.0.5",
    });
    assert.equal(denied.status, 401);
    const allowed = await handler(
      new Request(`http://proxy:3333/${AWS_HOST}/x`, {
        headers: { authorization: "Bearer proxy-secret" },
      }),
      { remoteAddress: "10.0.0.5" },
    );
    assert.equal(allowed.status, 200);
    assert.equal(seen.length, 1);
    assert.equal(seen[0]?.headers.get("authorization"), "Bearer aws-1");
  });

  it("strips identity headers on replace routes and sends fallbacks no credentials", async () => {
    const { fetcher, seen } = recordingFetch();
    const handler = createDatabricksFetchHandler(
      {
        profile: "FEVM-AI-TRANSFORMATION",
        routes: [
          {
            match: { pathPrefix: "/api/" },
            upstream: AITR_APP,
            policy: "replace",
            strip: ["identity"],
          },
          { fallback: "http://127.0.0.1:8766" },
        ],
      },
      dependencies(fetcher),
    );
    const headers = { cookie: "a=b", "x-forwarded-email": "x@example.com" };
    await handler(new Request("http://127.0.0.1:8765/api/whoami", { headers }));
    await handler(new Request("http://127.0.0.1:8765/index.html", { headers }));
    assert.equal(seen[0]?.headers.get("authorization"), "Bearer FEVM-AI-TRANSFORMATION-1");
    assert.equal(seen[0]?.headers.has("cookie"), false);
    assert.equal(seen[0]?.headers.has("x-forwarded-email"), false);
    assert.equal(seen[1]?.url, "http://127.0.0.1:8766/index.html");
    assert.equal(seen[1]?.headers.has("authorization"), false);
  });
});

describe("app sign-in redirects", () => {
  const signIn = () =>
    new Response(null, {
      status: 302,
      headers: {
        location:
          "https://fevm.cloud.databricks.com/oidc/oauth2/v2.0/authorize?client_id=x&redirect_uri=y",
      },
    });

  it("refreshes once, then answers 403 instead of the sign-in redirect", async () => {
    const credentials = fakeCredentials();
    const { fetcher, seen } = recordingFetch(signIn);
    const handler = createDatabricksFetchHandler({}, dependencies(fetcher, credentials));
    const response = await handler(new Request(`http://127.0.0.1:3333/${APP_HOST}/retail`), {
      remoteAddress: "127.0.0.1",
    });
    assert.equal(response.status, 403);
    assert.equal(response.headers.has("location"), false);
    assert.equal(response.headers.get("x-auth-proxy-error"), "app_credential_rejected");
    const body = (await response.json()) as { error: { profile: string; upstream: string } };
    assert.equal(body.error.profile, "FEVM-AI-TRANSFORMATION");
    assert.equal(body.error.upstream, AITR_APP);
    assert.deepEqual(
      seen.map((request) => request.headers.get("authorization")),
      ["Bearer FEVM-AI-TRANSFORMATION-1", "Bearer FEVM-AI-TRANSFORMATION-11"],
    );
  });

  it("returns the app response when the refreshed credential is accepted", async () => {
    const { fetcher } = recordingFetch((_request, index) =>
      index === 0 ? signIn() : new Response("ok"),
    );
    const response = await createDatabricksFetch({}, dependencies(fetcher))(`${AITR_APP}/retail`);
    assert.equal(await response.text(), "ok");
  });

  it("keeps ordinary app redirects", async () => {
    const { fetcher } = recordingFetch(
      () => new Response(null, { status: 302, headers: { location: "/home" } }),
    );
    const handler = createDatabricksFetchHandler({}, dependencies(fetcher));
    const response = await handler(new Request(`http://127.0.0.1:3333/${APP_HOST}/`), {
      remoteAddress: "127.0.0.1",
    });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), `/${APP_HOST}/home`);
  });
});

describe("surface parity", () => {
  it("sends the same upstream URL and injected headers from fetch and handler", async () => {
    const viaFetch = recordingFetch();
    const viaHandler = recordingFetch();
    await createDatabricksFetch({}, dependencies(viaFetch.fetcher))(`${AITR_APP}/api/whoami?x=1`);
    await createDatabricksFetchHandler({}, dependencies(viaHandler.fetcher))(
      new Request(`http://127.0.0.1:3333/${APP_HOST}/api/whoami?x=1`),
      { remoteAddress: "127.0.0.1" },
    );
    assert.equal(viaFetch.seen[0]?.url, viaHandler.seen[0]?.url);
    assert.equal(
      viaFetch.seen[0]?.headers.get("authorization"),
      viaHandler.seen[0]?.headers.get("authorization"),
    );
  });
});

describe("startAuthProxyServer", () => {
  const servers: Array<{ close(): Promise<void> }> = [];
  after(async () => {
    for (const server of servers) await server.close();
  });

  it("serves path-host requests over HTTP", async () => {
    const { fetcher, seen } = recordingFetch(() => new Response("from upstream"));
    const server = await startAuthProxyServer({ listen: "127.0.0.1:0" }, dependencies(fetcher));
    servers.push(server);
    const response = await fetch(`${server.url}/${AWS_HOST}/api/2.0/clusters/list`);
    assert.equal(await response.text(), "from upstream");
    assert.equal(seen[0]?.url, `${AWS_WORKSPACE}/api/2.0/clusters/list`);
    assert.equal(seen[0]?.headers.get("authorization"), "Bearer aws-1");
  });

  it("relays WebSocket upgrades to a fallback route", async () => {
    const echo = Bun.serve<string | null>({
      port: 0,
      hostname: "127.0.0.1",
      fetch(request, bunServer) {
        return bunServer.upgrade(request, { data: request.headers.get("authorization") })
          ? undefined
          : new Response("no upgrade", { status: 400 });
      },
      websocket: {
        message(socket, message) {
          socket.send(`echo:${message}:${socket.data ?? "none"}`);
        },
      },
    });
    servers.push({ close: async () => void echo.stop(true) });
    const { fetcher } = recordingFetch();
    const server = await startAuthProxyServer(
      { listen: "127.0.0.1:0", routes: [{ fallback: `http://127.0.0.1:${echo.port}` }] },
      dependencies(fetcher),
    );
    servers.push(server);
    const socket = new WebSocket(`${server.url.replace("http", "ws")}/ws`);
    const reply = await new Promise<string>((resolve, reject) => {
      socket.onopen = () => socket.send("hi");
      socket.onmessage = (event) => resolve(String(event.data));
      socket.onerror = () => reject(new Error("WebSocket failed"));
    });
    socket.close();
    assert.equal(reply, "echo:hi:none");
  });
});

describe("credentialedHeaders", () => {
  it("applies the HTTP credential policy to upgrade headers", async () => {
    const runtime = createDatabricksFetchRuntime({}, dependencies(recordingFetch().fetcher));
    const decision = decide(new URL(`http://127.0.0.1:3333/${APP_HOST}/ws`), runtime.decide);
    assert.ok(decision.action === "forward" && decision.credentialed);
    const headers = await credentialedHeaders(
      decision,
      { "sec-websocket-key": "k", host: "127.0.0.1:3333", cookie: "a=b" },
      runtime.forward,
    );
    assert.equal(headers.get("authorization"), "Bearer FEVM-AI-TRANSFORMATION-1");
    assert.equal(headers.get("sec-websocket-key"), "k");
    assert.equal(headers.has("host"), false);
  });
});

describe("verifyUpstreams", () => {
  it("reports the workspace identity", async () => {
    const { fetcher, seen } = recordingFetch(() => Response.json({ userName: "user@example.com" }));
    const [result] = await verifyUpstreams({ upstream: AWS_WORKSPACE }, dependencies(fetcher));
    assert.equal(result?.ok, true);
    assert.equal(result?.identity, "user@example.com");
    assert.equal(result?.profile, "aws");
    assert.equal(seen[0]?.url, `${AWS_WORKSPACE}/api/2.0/preview/scim/v2/Me`);
  });

  it("fails with the upstream, profile, and an OAuth hint for apps", async () => {
    const { fetcher } = recordingFetch(() => new Response(null, { status: 401 }));
    await assert.rejects(
      verifyUpstreams({ upstream: AITR_APP }, dependencies(fetcher)),
      (error) =>
        error instanceof UpstreamVerificationError &&
        error.message.includes(new URL(AITR_APP).origin) &&
        error.message.includes("FEVM-AI-TRANSFORMATION") &&
        error.message.includes("OAuth"),
    );
  });

  it("uses a route verify path and reports workspace failures", async () => {
    const { fetcher, seen } = recordingFetch(() => new Response(null, { status: 403 }));
    await assert.rejects(
      verifyUpstreams(
        { routes: [{ upstream: AWS_WORKSPACE, verifyPath: "/api/health" }] },
        dependencies(fetcher),
      ),
      (error) => error instanceof UpstreamVerificationError && error.message.includes("HTTP 403"),
    );
    assert.equal(seen[0]?.url, `${AWS_WORKSPACE}/api/health`);
  });
});

describe("log redaction", () => {
  it("logs routing at debug level without credential values", async () => {
    const lines: string[] = [];
    const writes = { out: process.stdout.write, err: process.stderr.write };
    const capture = (chunk: unknown) => {
      lines.push(String(chunk));
      return true;
    };
    process.stdout.write = capture as typeof process.stdout.write;
    process.stderr.write = capture as typeof process.stderr.write;
    const previous = process.env.LOG_LEVEL;
    process.env.LOG_LEVEL = "debug";
    try {
      const { fetcher } = recordingFetch();
      const handler = createDatabricksFetchHandler({}, dependencies(fetcher));
      await handler(new Request(`http://127.0.0.1:3333/${AWS_HOST}/x`), {
        remoteAddress: "127.0.0.1",
      });
      await handler(
        new Request("http://127.0.0.1:3333/other-1111111111111111.aws.databricksapps.com/"),
        { remoteAddress: "127.0.0.1" },
      );
    } finally {
      process.stdout.write = writes.out;
      process.stderr.write = writes.err;
      if (previous === undefined) delete process.env.LOG_LEVEL;
      else process.env.LOG_LEVEL = previous;
    }
    const output = lines.join("");
    assert.match(output, /selected Databricks profile/);
    assert.match(output, /auth-proxy routed request/);
    assert.match(output, /no Databricks profile selected/);
    assert.equal(output.includes("Bearer aws-"), false);
  });
});
