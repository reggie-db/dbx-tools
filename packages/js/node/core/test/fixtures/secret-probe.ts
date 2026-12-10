/** Runs native authenticated secret lookup with isolated credentials and HTTP responses. */
import assert from "node:assert/strict";
import { appendFileSync } from "node:fs";
import { configUtils } from "../../index.ts";

const options = JSON.parse(process.argv[3]!) as configUtils.ConfigOptions;
const failure = process.env.PROBE_FAILURE;
if (failure === "auth") process.env.DATABRICKS_AUTH_TYPE = "private-value";
const secrets = JSON.parse(process.env.PROBE_SECRETS!) as Record<string, Record<string, string>>;
globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : input);
  assert.equal(url.origin, "https://example.cloud.databricks.com");
  assert.equal(url.pathname, "/api/2.0/secrets/get");
  assert.equal(new Headers(init?.headers).get("authorization"), "Bearer fixture-token");
  assert.equal(init?.redirect, "error");
  assert.ok(init.signal);
  const requestedScope = url.searchParams.get("scope")!;
  const requestedKey = url.searchParams.get("key")!;
  appendFileSync(process.env.PROBE_CALLS!, JSON.stringify([requestedScope, requestedKey]) + "\n");
  if (failure === "network" || failure === "redirect") throw new TypeError("private-value");
  if (failure === "timeout") throw new DOMException("private-value", "TimeoutError");
  if (failure === "body-network") {
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.error(new TypeError("private-value"));
        },
      }),
    );
  }
  if (failure === "unauthenticated") return new Response("private-value", { status: 401 });
  if (failure === "rate-limit") return new Response("private-value", { status: 429 });
  if (failure === "invalid-parameter") return new Response("private-value", { status: 400 });
  if (failure === "unavailable") return new Response("private-value", { status: 503 });
  if (failure === "empty-body") return new Response("");
  if (failure === "no-content") return new Response(null, { status: 204 });
  if (failure === "accepted") {
    return Response.json({ value: Buffer.from("not-ready").toString("base64") }, { status: 202 });
  }
  if (failure === "json") return new Response("private-value");
  if (failure === "schema") return Response.json({ value: null, message: "private-value" });
  if (failure === "permission" || failure === "permission-dne") {
    return Response.json(
      { error_code: "PERMISSION_DENIED", message: "RESOURCE_DOES_NOT_EXIST private-value" },
      { status: 403 },
    );
  }
  if (failure === "server") {
    return Response.json(
      { error_code: "INTERNAL_ERROR", message: "private-value" },
      { status: 500 },
    );
  }
  if (failure === "unstructured-404") return new Response("private-value", { status: 404 });
  const scope = Object.keys(secrets).find(
    (scope) => scope.toLowerCase() === requestedScope.toLowerCase(),
  );
  const key = Object.keys(secrets[scope!] ?? {}).find(
    (key) => key.toLowerCase() === requestedKey.toLowerCase(),
  );
  if (key === undefined) {
    return Response.json({ error_code: "RESOURCE_DOES_NOT_EXIST" }, { status: 404 });
  }
  return Response.json({
    value:
      failure === "base64"
        ? "private-value"
        : failure === "utf8"
          ? Buffer.from([255]).toString("base64")
          : Buffer.from(secrets[scope!]![key]!).toString("base64"),
  });
}) as typeof fetch;
try {
  const results: (string | undefined)[] = [];
  for (let i = 0; i < Number(process.env.PROBE_READS ?? "1"); i++) {
    results.push(
      process.env.PROBE_SYNC === "true"
        ? configUtils.resolveValue(process.argv[2]!, options)
        : await configUtils.resolveValueAsync(process.argv[2]!, options),
    );
  }
  process.stdout.write(JSON.stringify({ results }));
} catch (error) {
  process.stdout.write(
    JSON.stringify({
      error: error instanceof Error ? error.message : String(error),
      hasCause: error instanceof Error && error.cause !== undefined,
    }),
  );
}
