import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import type { IncomingMessage } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";

import { INVALID_SPAN_CONTEXT, trace, type Span, type TracerProvider } from "@opentelemetry/api";

import {
  applyConfiguredOtlpEndpoints,
  configuredOtlpEndpoints,
  configureNativeHttpTelemetry,
  deferredNativeTracerProvider,
  excludeHttpTelemetryRequest,
  excludeUnparentedOutgoingHttpTelemetry,
  stampHttpTraceUser,
  USER_TRACE_ATTRIBUTE,
} from "../src/telemetry.ts";

describe("AppKit OTLP configuration", () => {
  it("resolves a local dotenv value before AppKit initializes its exporter", () => {
    const directory = mkdtempSync(join(tmpdir(), "dbx-otel-"));
    writeFileSync(join(directory, ".env"), "OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4314\n");
    const originalEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    const originalScopedEndpoint = process.env.DBX_TOOLS_OTEL_EXPORTER_OTLP_ENDPOINT;
    const originalAppOverride = process.env.DBX_TOOLS_DATABRICKS_APP_ENV;
    try {
      delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
      delete process.env.DBX_TOOLS_OTEL_EXPORTER_OTLP_ENDPOINT;
      process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "false";
      assert.equal(configuredOtlpEndpoints({ cwd: directory }).base, "http://localhost:4314");
      applyConfiguredOtlpEndpoints({ cwd: directory });
      assert.equal(process.env.OTEL_EXPORTER_OTLP_ENDPOINT, "http://localhost:4314");
    } finally {
      if (originalEndpoint === undefined) {
        delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
      } else {
        process.env.OTEL_EXPORTER_OTLP_ENDPOINT = originalEndpoint;
      }
      if (originalScopedEndpoint === undefined) {
        delete process.env.DBX_TOOLS_OTEL_EXPORTER_OTLP_ENDPOINT;
      } else {
        process.env.DBX_TOOLS_OTEL_EXPORTER_OTLP_ENDPOINT = originalScopedEndpoint;
      }
      if (originalAppOverride === undefined) {
        delete process.env.DBX_TOOLS_DATABRICKS_APP_ENV;
      } else {
        process.env.DBX_TOOLS_DATABRICKS_APP_ENV = originalAppOverride;
      }
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

function request(url: string, method = "GET"): IncomingMessage {
  return { method, url } as IncomingMessage;
}

describe("AppKit HTTP telemetry", () => {
  it("excludes HEAD requests by default", () => {
    assert.equal(excludeHttpTelemetryRequest(request("/", "HEAD")), true);
    assert.equal(excludeHttpTelemetryRequest(request("/api/chat")), false);
  });

  it("supports exact and prefix exclusions without matching sibling paths", () => {
    const options = { exclude: ["/healthz", "/sandbox/*"] } as const;

    assert.equal(excludeHttpTelemetryRequest(request("/healthz?full=true"), options), true);
    assert.equal(excludeHttpTelemetryRequest(request("/sandbox/service/socket"), options), true);
    assert.equal(excludeHttpTelemetryRequest(request("/sandbox"), options), false);
    assert.equal(excludeHttpTelemetryRequest(request("/sandboxes/service"), options), false);
    assert.equal(excludeHttpTelemetryRequest(request("/api/chat"), options), false);
  });

  it("combines path exclusions with a caller-owned filter", () => {
    assert.equal(
      excludeHttpTelemetryRequest(request("/events"), {
        filter: (incoming) => incoming.headers?.upgrade === "websocket",
      }),
      false,
    );
    assert.equal(
      excludeHttpTelemetryRequest(
        { url: "/events", headers: { upgrade: "websocket" } } as IncomingMessage,
        { filter: (incoming) => incoming.headers.upgrade === "websocket" },
      ),
      true,
    );
  });

  it("stamps forwarded email or user id onto native request spans", () => {
    const attributes = new Map<string, unknown>();
    const span = trace.wrapSpanContext(INVALID_SPAN_CONTEXT);
    span.setAttribute = (name, value) => {
      attributes.set(name, value);
      return span;
    };

    stampHttpTraceUser(span, {
      headers: {
        "x-forwarded-user": "user-1",
        "x-forwarded-email": "ada@example.com",
      },
    });
    assert.equal(attributes.get(USER_TRACE_ATTRIBUTE), "ada@example.com");

    attributes.clear();
    stampHttpTraceUser(span, { headers: { "x-forwarded-user": "user-1" } });
    assert.equal(attributes.get(USER_TRACE_ATTRIBUTE), "user-1");
  });

  it("excludes only outgoing requests without a recording parent span", () => {
    assert.equal(excludeUnparentedOutgoingHttpTelemetry(), true);
    const span = trace.wrapSpanContext(INVALID_SPAN_CONTEXT);
    span.isRecording = () => true;
    assert.equal(excludeUnparentedOutgoingHttpTelemetry(undefined, span), false);
  });

  it("extends AppKit's native filter without replacing its defaults", async () => {
    const require = createRequire(import.meta.url);
    const packageRoot = path.dirname(require.resolve("@databricks/appkit/package.json"));
    const moduleUrl = pathToFileURL(
      path.join(packageRoot, "dist", "telemetry", "instrumentations.js"),
    ).href;
    const loaded = (await import(moduleUrl)) as {
      instrumentations: {
        http: {
          getConfig(): {
            ignoreIncomingRequestHook?: (incoming: IncomingMessage) => boolean;
            ignoreOutgoingRequestHook?: (outgoing: unknown) => boolean;
            applyCustomAttributesOnSpan?: (span: Span, request: unknown) => void;
          };
          setConfig(config: Record<string, unknown>): void;
        };
      };
    };
    const instrumentation = loaded.instrumentations.http;
    const original = instrumentation.getConfig();
    try {
      const attributes = new Map<string, unknown>();
      await configureNativeHttpTelemetry({
        exclude: ["/lakebox/*"],
        outgoingFilter: (outgoing) => (outgoing as { path?: string }).path === "/telemetry-ext",
        spanHook: (span) => span.setAttribute("test.user", "ada"),
      });
      const filter = instrumentation.getConfig().ignoreIncomingRequestHook;
      const outgoingFilter = instrumentation.getConfig().ignoreOutgoingRequestHook;
      const spanHook = instrumentation.getConfig().applyCustomAttributesOnSpan;
      assert.ok(filter);
      assert.ok(outgoingFilter);
      assert.ok(spanHook);
      assert.equal(filter(request("/health")), true);
      assert.equal(filter(request("/", "HEAD")), true);
      assert.equal(filter(request("/lakebox/user/service")), true);
      assert.equal(filter(request("/api/mastra/chat/support")), false);
      assert.equal(outgoingFilter({ path: "/telemetry-ext" }), true);
      assert.equal(outgoingFilter({ path: "/api/2.0/serving-endpoints" }), false);
      const span = trace.wrapSpanContext(INVALID_SPAN_CONTEXT);
      span.setAttribute = (name, value) => {
        attributes.set(name, value);
        return span;
      };
      spanHook(span, request("/api/chat"));
      assert.equal(attributes.get("test.user"), "ada");
    } finally {
      instrumentation.setConfig(original);
    }
  });

  it("resolves AppKit's tracer provider when a tracer method is invoked", async () => {
    const require = createRequire(import.meta.url);
    const packageRoot = path.dirname(require.resolve("@databricks/appkit/package.json"));
    const moduleUrl = pathToFileURL(
      path.join(packageRoot, "dist", "telemetry", "telemetry-manager.js"),
    ).href;
    const loaded = (await import(moduleUrl)) as {
      TelemetryManager: {
        getInstance(): { tracerProvider?: TracerProvider };
      };
    };
    const manager = loaded.TelemetryManager.getInstance();
    const original = manager.tracerProvider;
    const expected = trace.wrapSpanContext(INVALID_SPAN_CONTEXT);
    try {
      const provider = await deferredNativeTracerProvider();
      const tracer = provider.getTracer("test");
      const delegate = trace.getTracer("test-delegate");
      delegate.startSpan = () => expected;
      manager.tracerProvider = {
        getTracer: () => delegate,
      };
      assert.equal(tracer.startSpan("span"), expected);
    } finally {
      manager.tracerProvider = original;
    }
  });
});
