import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it, mock } from "node:test";
import { fileURLToPath } from "node:url";
import { MASTRA_AUTH_MODE_KEY, type WorkspaceClientLike } from "@dbx-tools/appkit";
import { Agent } from "@mastra/core/agent";
import { MASTRA_THREAD_ID_KEY } from "@mastra/core/request-context";
import { createMockModel } from "@mastra/core/test-utils/llm-mock";
import {
  ucLocationFromExperimentTags,
  DATABRICKS_TRACE_DESTINATION_PATH_TAG,
} from "@mlflow/core/dist/core/destination.js";
import { context, trace } from "@opentelemetry/api";
import type { ReadableSpan, Span, SpanProcessor } from "@opentelemetry/sdk-trace-base";
import { NodeTracerProvider } from "@opentelemetry/sdk-trace-node";

import { AppMlflowTraceInfoSpanProcessor } from "../src/_telemetry.ts";
import { configuredMlflowExperiment, MASTRA_USER_EMAIL_KEY } from "../src/config.ts";
import {
  AgentTraceSpanProcessor,
  appMlflowTraceInfoConfigured,
  directMlflowTraceLocation,
  directMlflowTracingConfigured,
  directMlflowTrackingUri,
  flushDirectMlflowTracing,
  initializeAppMlflowTraceInfo,
  initializeRequestMlflowTraceInfo,
  logFeedback,
  mlflowAssessmentTraceId,
  mlflowEnabled,
  mlflowUcTracePrefix,
  mlflowExperimentManagerUrl,
  mlflowExperimentViewerUrl,
  persistAppMlflowTraceInfo,
  resetAppMlflowTraceInfo,
  resetUcTracePrefixCache,
  ucTracePrefixFromExperimentTags,
} from "../src/mlflow.ts";
import { isOtlpTracingConfigured } from "../src/observability.ts";
import { APPKIT_AGENT_TRACE_ROOT_ATTR } from "../src/trace-attributes.ts";

const originalExperimentId = process.env.MLFLOW_EXPERIMENT_ID;
const originalExperimentName = process.env.MLFLOW_EXPERIMENT_NAME;
const originalUcPrefix = process.env.MLFLOW_UC_TRACE_PREFIX;
const originalUcSegments = new Map(
  ["MLFLOW_UC_CATALOG", "MLFLOW_UC_SCHEMA", "MLFLOW_UC_TABLE_PREFIX"].map((key) => [
    key,
    process.env[key],
  ]),
);
const originalMlflowWarehouseId = process.env.MLFLOW_TRACING_SQL_WAREHOUSE_ID;
const originalDatabricksWarehouseId = process.env.DATABRICKS_WAREHOUSE_ID;
const originalTrackingUri = process.env.MLFLOW_TRACKING_URI;
const originalProfile = process.env.DATABRICKS_CONFIG_PROFILE;
const originalAppOverride = process.env.DBX_TOOLS_DATABRICKS_APP_ENV;
const originalOtlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
const originalOtlpTracesEndpoint = process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;
const originalConfigDotenv = process.env.DBX_TOOLS_CONFIG_DOTENV;
const originalConfigBundle = process.env.DBX_TOOLS_CONFIG_BUNDLE;
const originalConfigApp = process.env.DBX_TOOLS_CONFIG_APP;
const originalFetch = globalThis.fetch;

class RecordingSpanProcessor implements SpanProcessor {
  readonly started: string[] = [];
  readonly ended: string[] = [];

  onStart(span: Span): void {
    this.started.push(span.name);
  }

  onEnd(span: ReadableSpan): void {
    this.ended.push(span.name);
  }

  async forceFlush(): Promise<void> {}

  async shutdown(): Promise<void> {}
}

afterEach(() => {
  for (const [key, value] of originalUcSegments) restoreEnvironment(key, value);
  restoreEnvironment("MLFLOW_EXPERIMENT_ID", originalExperimentId);
  restoreEnvironment("MLFLOW_EXPERIMENT_NAME", originalExperimentName);
  restoreEnvironment("MLFLOW_UC_TRACE_PREFIX", originalUcPrefix);
  restoreEnvironment("MLFLOW_TRACING_SQL_WAREHOUSE_ID", originalMlflowWarehouseId);
  restoreEnvironment("DATABRICKS_WAREHOUSE_ID", originalDatabricksWarehouseId);
  restoreEnvironment("MLFLOW_TRACKING_URI", originalTrackingUri);
  restoreEnvironment("DATABRICKS_CONFIG_PROFILE", originalProfile);
  restoreEnvironment("DBX_TOOLS_DATABRICKS_APP_ENV", originalAppOverride);
  restoreEnvironment("OTEL_EXPORTER_OTLP_ENDPOINT", originalOtlpEndpoint);
  restoreEnvironment("OTEL_EXPORTER_OTLP_TRACES_ENDPOINT", originalOtlpTracesEndpoint);
  restoreEnvironment("DBX_TOOLS_CONFIG_DOTENV", originalConfigDotenv);
  restoreEnvironment("DBX_TOOLS_CONFIG_BUNDLE", originalConfigBundle);
  restoreEnvironment("DBX_TOOLS_CONFIG_APP", originalConfigApp);
  resetUcTracePrefixCache();
  resetAppMlflowTraceInfo();
  globalThis.fetch = originalFetch;
});

describe("MLflow Node ESM compatibility", () => {
  it("uses exact published filenames for every deep import", () => {
    const source = readFileSync(new URL("../src/mlflow.ts", import.meta.url), "utf8");
    const specifiers = [...source.matchAll(/["'](@mlflow\/core\/dist\/[^"']+)["']/g)].map(
      ([, specifier]) => specifier!,
    );

    assert.ok(specifiers.length > 0);
    assert.ok(specifiers.every((specifier) => specifier.endsWith(".js")));
    const imported = spawnSync(
      "node",
      [
        "--input-type=module",
        "--eval",
        `await Promise.all(${JSON.stringify(specifiers)}.map((specifier) => import(specifier)))`,
      ],
      {
        cwd: fileURLToPath(new URL("..", import.meta.url)),
        encoding: "utf8",
      },
    );
    assert.equal(imported.status, 0, imported.stderr);
  });
});

describe("direct MLflow configuration", () => {
  it("resolves the experiment through the normal dotenv fallback", () => {
    const directory = mkdtempSync(join(tmpdir(), "dbx-mlflow-"));
    writeFileSync(join(directory, ".env"), "MLFLOW_EXPERIMENT_ID=from-dotenv\n");
    try {
      delete process.env.MLFLOW_EXPERIMENT_ID;
      process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "false";
      assert.equal(configuredMlflowExperiment({ cwd: directory }).id, "from-dotenv");
      process.env.MLFLOW_EXPERIMENT_ID = "from-env";
      assert.equal(configuredMlflowExperiment({ cwd: directory }).id, "from-env");
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("injects the selected Databricks profile automatically outside Apps", () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "false";
    process.env.DATABRICKS_CONFIG_PROFILE = "workspace-profile";
    delete process.env.MLFLOW_TRACKING_URI;

    assert.equal(directMlflowTrackingUri(), "databricks://workspace-profile");
  });

  it("never starts a direct provider inside a Databricks App", () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    process.env.MLFLOW_TRACKING_URI = "databricks";

    assert.equal(directMlflowTrackingUri(), undefined);
    assert.equal(directMlflowTracingConfigured(), false);
  });

  it("enables trace-info promotion for an App OTLP deployment", () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4314";

    assert.equal(appMlflowTraceInfoConfigured(), true);
    assert.equal(mlflowEnabled(), true);
  });

  it("preserves the traces-only endpoint signal for Mastra tracing", () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT = "http://localhost:4314/v1/traces";

    assert.equal(isOtlpTracingConfigured(), true);
    assert.equal(appMlflowTraceInfoConfigured(), true);
    assert.equal(mlflowEnabled(), true);
  });

  it("keeps raw OTLP presence separate from MLflow's nonblank endpoint check", () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "  ";
    delete process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;

    assert.equal(isOtlpTracingConfigured(), true);
    assert.equal(appMlflowTraceInfoConfigured(), false);
    assert.equal(mlflowEnabled(), false);
  });

  it("parses the existing UC trace prefix for the direct SDK", () => {
    process.env.MLFLOW_UC_TRACE_PREFIX = "reggie_pierce_aws_catalog.mlflow_traces.demo";
    assert.deepEqual(
      directMlflowTraceLocation(),
      ucLocationFromExperimentTags({
        [DATABRICKS_TRACE_DESTINATION_PATH_TAG]: process.env.MLFLOW_UC_TRACE_PREFIX,
      }),
    );
  });

  it("enables MLflow feedback for automatic local direct tracing", () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "false";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    delete process.env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT;

    assert.equal(directMlflowTracingConfigured(), true);
    assert.equal(mlflowEnabled(), true);
  });
});

describe("Databricks Apps MLflow trace-info promotion", () => {
  it("rejects invalid explicit destinations once without discovery or disabling OTLP", async () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4314";
    const lines: string[] = [];
    const warnings = mock.method(process.stderr, "write", (chunk: string | Uint8Array) => {
      lines.push(String(chunk));
      return true;
    });
    const fetcher = mock.method(globalThis, "fetch", async () => {
      throw new Error("Must not discover over invalid explicit configuration");
    });
    try {
      for (const prefix of [
        "bare",
        "cat..prefix",
        "cat.schema.",
        "cat.schema.prefix.extra",
        "",
        "cat.schema .prefix",
      ]) {
        process.env.MLFLOW_UC_TRACE_PREFIX = prefix;
        assert.equal(directMlflowTraceLocation(), undefined);
        assert.equal(await initializeAppMlflowTraceInfo(workspaceClient()), false);
        assert.equal(await mlflowUcTracePrefix(workspaceClient()), undefined);
        assert.equal(isOtlpTracingConfigured(), true);
      }
      assert.equal(lines.filter((line) => line.includes("catalog.schema.prefix")).length, 1);
      assert.equal(fetcher.mock.calls.length, 0);
    } finally {
      warnings.mock.restore();
    }
  });

  it("uses one precedence for separate variables, full prefixes, and experiment discovery", async () => {
    process.env.MLFLOW_UC_TRACE_PREFIX = "other.schema.prefix";
    process.env.MLFLOW_UC_CATALOG = " cat ";
    process.env.MLFLOW_UC_SCHEMA = "schema";
    process.env.MLFLOW_UC_TABLE_PREFIX = "prefix";
    assert.equal(await mlflowUcTracePrefix(workspaceClient()), "cat.schema.prefix");
    assert.equal(directMlflowTraceLocation()?.catalogName, "cat");
    delete process.env.MLFLOW_UC_SCHEMA;
    assert.equal(await mlflowUcTracePrefix(workspaceClient()), undefined);
    for (const key of originalUcSegments.keys()) delete process.env[key];
    process.env.MLFLOW_UC_TRACE_PREFIX = "trace:/cat.schema.prefix/";
    assert.equal(await mlflowUcTracePrefix(workspaceClient()), "cat.schema.prefix");
  });

  it("bounds pending promotion without delaying native turns or flushing per turn", async () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    process.env.MLFLOW_UC_TRACE_PREFIX = "cat.schema.demo";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4314";
    const pending = Promise.withResolvers<Response>();
    const started = Promise.withResolvers<void>();
    let requests = 0;
    mock.method(globalThis, "fetch", async (...[, init]: Parameters<typeof globalThis.fetch>) => {
      assert.ok(init?.signal);
      requests += 1;
      if (requests === 32) started.resolve();
      return pending.promise;
    });
    assert.equal(await initializeAppMlflowTraceInfo(workspaceClient()), true);
    for (let index = 0; index < 40; index += 1) {
      persistAppMlflowTraceInfo({
        traceId: "a".repeat(32),
        requestTime: 1,
        executionDuration: 1,
        error: false,
        tags: {},
      });
    }
    await started.promise;
    assert.equal(requests, 32);
    const agent = new Agent({
      id: "nonblocking",
      name: "Nonblocking",
      instructions: "Reply.",
      model: createMockModel({ mockText: "hello", version: "v2" }),
    });
    for (const prompt of ["first", "second"]) {
      const result = await agent.stream(prompt);
      let text = "";
      for await (const part of result.textStream) text += part;
      assert.equal(text, "hello");
      assert.equal(requests, 32);
    }
    pending.resolve(Response.json({}));
    await flushDirectMlflowTracing();
    const chatSource = readFileSync(new URL("../src/chat.ts", import.meta.url), "utf8");
    assert.doesNotMatch(
      chatSource,
      /forceFlush|\.shutdown\(|initializeAppMlflow|initializeDirectMlflow/,
    );
    const serverSource = readFileSync(new URL("../src/server.ts", import.meta.url), "utf8");
    assert.doesNotMatch(serverSource, /await initializeRequestMlflowTraceInfo/);
  });

  it("omits unrestricted tool payloads from previews and promotes error state", async () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    process.env.MLFLOW_UC_TRACE_PREFIX = "cat.schema.demo";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4314";
    const bodies: Array<Record<string, unknown>> = [];
    mock.method(globalThis, "fetch", async (...[, init]: Parameters<typeof globalThis.fetch>) => {
      bodies.push(JSON.parse(String(init?.body)));
      return Response.json({});
    });
    assert.equal(await initializeAppMlflowTraceInfo(workspaceClient()), true);
    const provider = new NodeTracerProvider({
      spanProcessors: [new AppMlflowTraceInfoSpanProcessor()],
    });
    const tracer = provider.getTracer("preview-safety");
    const root = tracer.startSpan("invoke_agent", {
      attributes: {
        "gen_ai.operation.name": "invoke_agent",
        "mastra.agent_run.input": JSON.stringify([
          { role: "tool", content: "token secret SQL connection string" },
        ]),
        "mastra.agent_run.output": JSON.stringify({
          toolResults: [{ sql: "private SQL", credential: "private" }],
        }),
      },
    });
    root.setStatus({ code: 2, message: "unsafe integration error" });
    root.end();
    const bounded = tracer.startSpan("invoke_agent", {
      attributes: {
        "gen_ai.operation.name": "invoke_agent",
        "mastra.agent_run.input": JSON.stringify([{ role: "user", content: "q".repeat(10_000) }]),
        "mastra.agent_run.output": JSON.stringify({ text: "a".repeat(10_000), token: "private" }),
      },
    });
    bounded.end();
    await flushDirectMlflowTracing();
    await provider.shutdown();
    assert.equal(bodies[0]?.state, "ERROR");
    assert.equal(bodies[0]?.request_preview, undefined);
    assert.equal(bodies[0]?.response_preview, undefined);
    assert.equal(String(bodies[1]?.request_preview).length, 8_000);
    assert.equal(String(bodies[1]?.response_preview).length, 8_000);
    assert.doesNotMatch(JSON.stringify(bodies), /private|secret|SQL|connection|unsafe/);
  });
  it("retries trace-location discovery with a request-scoped client", async () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4314";
    let requests = 0;
    mock.method(globalThis, "fetch", async () => {
      requests += 1;
      if (requests === 1) return new Response("forbidden", { status: 403 });
      return Response.json({
        experiment: {
          experiment_id: "123",
          trace_location: {
            uc_trace_location: {
              catalog: "cat",
              schema: "schema",
              table_prefix: "demo",
            },
          },
        },
      });
    });

    assert.equal(await initializeAppMlflowTraceInfo(workspaceClient()), false);
    assert.equal(await initializeRequestMlflowTraceInfo(workspaceClient()), true);
    assert.equal(requests, 2);
  });

  it("names the missing permission or setting once across startup and request retries", async () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4314";
    mock.method(globalThis, "fetch", async () => new Response("forbidden", { status: 403 }));
    const lines: string[] = [];
    const warnings = mock.method(process.stderr, "write", (chunk: string | Uint8Array) => {
      lines.push(String(chunk));
      return true;
    });
    try {
      assert.equal(await initializeAppMlflowTraceInfo(workspaceClient()), false);
      assert.equal(await initializeRequestMlflowTraceInfo(workspaceClient()), false);
    } finally {
      warnings.mock.restore();
    }
    const reported = lines.filter((line) => line.includes("promotion unavailable"));
    assert.equal(reported.length, 1);
    assert.match(reported[0]!, /Grant CAN_READ.*MLFLOW_UC_TRACE_PREFIX/);
  });

  it("persists trace tags and user metadata without uploading spans", async () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4314";
    const urls: string[] = [];
    const bodies: unknown[] = [];
    mock.method(
      globalThis,
      "fetch",
      async (...[input, init]: Parameters<typeof globalThis.fetch>) => {
        const url = String(input);
        urls.push(url);
        if (url.includes("/api/2.0/mlflow/experiments/get?")) {
          return Response.json({
            experiment: {
              experiment_id: "123",
              trace_location: {
                uc_trace_location: {
                  catalog: "cat",
                  schema: "schema",
                  table_prefix: "demo",
                  effective_table_prefix: "demo",
                },
              },
            },
          });
        }
        bodies.push(JSON.parse(String(init?.body ?? "{}")));
        return Response.json({});
      },
    );

    assert.equal(await initializeAppMlflowTraceInfo(workspaceClient()), true);
    persistAppMlflowTraceInfo({
      traceId: "0123456789abcdef0123456789abcdef",
      requestTime: 1000,
      executionDuration: 250,
      error: false,
      requestPreview: "question",
      responsePreview: "answer",
      user: "ada@example.com",
      tags: {
        agent: "model-a",
        genie: "true",
        sp_auth: "true",
        tunnel: "portr",
        tunnel_subdomain: "demo",
      },
    });
    await flushDirectMlflowTracing();

    assert.equal(
      urls[1],
      "https://workspace.example.com/api/4.0/mlflow/traces/cat.schema.demo/0123456789abcdef0123456789abcdef/info",
    );
    assert.deepEqual(bodies[0], {
      trace_id: "trace:/cat.schema.demo/0123456789abcdef0123456789abcdef",
      trace_location: {
        type: "UC_TABLE_PREFIX",
        uc_table_prefix: {
          catalog_name: "cat",
          schema_name: "schema",
          table_prefix: "demo",
        },
      },
      request_preview: "question",
      response_preview: "answer",
      request_time: "1970-01-01T00:00:01.000Z",
      execution_duration: "0.25s",
      state: "OK",
      trace_metadata: {
        "mlflow.trace_schema.version": "4",
        "mlflow.trace.user": "ada@example.com",
      },
      tags: {
        agent: "model-a",
        genie: "true",
        sp_auth: "true",
        tunnel: "portr",
        tunnel_subdomain: "demo",
      },
      assessments: [],
    });
  });

  it("promotes clean fields from the actual exported Mastra trace", async () => {
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "true";
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://localhost:4314";
    const urls: string[] = [];
    const bodies: Array<Record<string, unknown>> = [];
    mock.method(
      globalThis,
      "fetch",
      async (...[input, init]: Parameters<typeof globalThis.fetch>) => {
        const url = String(input);
        urls.push(url);
        if (url.includes("/api/2.0/mlflow/experiments/get?")) {
          return Response.json({
            experiment: {
              experiment_id: "123",
              tags: [
                {
                  key: "mlflow.experiment.databricksTraceDestinationPath",
                  value: "cat.schema.demo",
                },
              ],
            },
          });
        }
        bodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
        return Response.json({});
      },
    );
    assert.equal(await initializeAppMlflowTraceInfo(workspaceClient()), true);

    const provider = new NodeTracerProvider({
      spanProcessors: [new AppMlflowTraceInfoSpanProcessor()],
    });
    const tracer = provider.getTracer("mastra");
    const root = tracer.startSpan("invoke_agent Support", {
      attributes: {
        "gen_ai.operation.name": "invoke_agent",
        "gen_ai.agent.id": "support",
        "mastra.agent_run.input": JSON.stringify([
          { role: "user", parts: [{ type: "text", text: "clean question" }] },
        ]),
        "mastra.agent_run.output": JSON.stringify({ text: "clean answer" }),
        [`mastra.metadata.${MASTRA_USER_EMAIL_KEY}`]: "ada@example.com",
        [`mastra.metadata.${MASTRA_THREAD_ID_KEY}`]: "thread-7",
        [`mastra.metadata.${MASTRA_AUTH_MODE_KEY}`]: "obo",
      },
    });
    const rootContext = trace.setSpan(context.active(), root);
    const model = tracer.startSpan(
      "chat model-a",
      { attributes: { "gen_ai.request.model": "model-a" } },
      rootContext,
    );
    model.end();
    tracer.startSpan("execute_tool ask_genie", undefined, rootContext).end();
    const traceId = root.spanContext().traceId;
    root.end();
    await flushDirectMlflowTracing();
    await provider.shutdown();

    assert.match(urls[1] ?? "", new RegExp(`/${traceId}/info$`));
    assert.equal(bodies[0]?.request_preview, "clean question");
    assert.equal(bodies[0]?.response_preview, "clean answer");
    assert.deepEqual(bodies[0]?.tags, {
      agent: "model-a",
      genie: "true",
      obo_auth: "true",
    });
    assert.deepEqual(bodies[0]?.trace_metadata, {
      "mlflow.trace_schema.version": "4",
      "mlflow.trace.user": "ada@example.com",
      "mlflow.trace.session": "thread-7",
    });
  });
});

describe("direct MLflow span filtering", () => {
  it("keeps chat semantics while dropping unrelated HTTP and cache spans", () => {
    const recording = new RecordingSpanProcessor();
    const provider = new NodeTracerProvider({
      spanProcessors: [new AgentTraceSpanProcessor(recording)],
    });
    const httpTracer = provider.getTracer("@opentelemetry/instrumentation-http");
    const cacheTracer = provider.getTracer("cache-manager-cache-manager");
    const mastraTracer = provider.getTracer("mastra");

    const health = httpTracer.startSpan("GET /health", {
      attributes: { "http.target": "/health" },
    });
    health.end();

    const root = mastraTracer.startSpan("mastra.chat_turn", {
      attributes: { [APPKIT_AGENT_TRACE_ROOT_ATTR]: true },
    });
    const parent = trace.setSpan(context.active(), root);
    const request = httpTracer.startSpan("POST", undefined, parent);
    const cache = cacheTracer.startSpan("cache.getOrExecute", undefined, parent);
    const model = mastraTracer.startSpan("model_generation", undefined, parent);
    request.end();
    cache.end();
    model.end();
    root.end();

    assert.deepEqual(recording.started, ["mastra.chat_turn", "model_generation"]);
    assert.deepEqual(recording.ended, ["model_generation", "mastra.chat_turn"]);
  });

  it("accepts an explicitly tagged owned chat root", () => {
    const recording = new RecordingSpanProcessor();
    const provider = new NodeTracerProvider({
      spanProcessors: [new AgentTraceSpanProcessor(recording)],
    });
    const root = provider.getTracer("telemetry").startSpan("mastra.chat_turn", {
      attributes: { [APPKIT_AGENT_TRACE_ROOT_ATTR]: true },
    });
    root.end();

    assert.deepEqual(recording.started, ["mastra.chat_turn"]);
    assert.deepEqual(recording.ended, ["mastra.chat_turn"]);
  });
});

describe("UC assessment trace ids", () => {
  it("uses the bare trace id when no UC prefix is configured", () => {
    assert.equal(mlflowAssessmentTraceId("tr-abc"), "tr-abc");
  });

  it("builds the UC URI Databricks assessments expect", () => {
    assert.equal(
      mlflowAssessmentTraceId("tr-abc", "trace:/reggie.mlflow_traces.demo_otel/"),
      "trace:/reggie.mlflow_traces.demo_otel/abc",
    );
  });
});

describe("UC prefix from experiment tags", () => {
  it("reads the three-part destination path Databricks stores on the experiment", () => {
    assert.equal(
      ucTracePrefixFromExperimentTags([
        {
          key: "mlflow.experiment.databricksTraceDestinationPath",
          value: "reggie.mlflow_traces.demo_otel",
        },
      ]),
      "reggie.mlflow_traces.demo_otel",
    );
  });

  it("falls back to the spans table when the destination path is schema-linked", () => {
    assert.equal(
      ucTracePrefixFromExperimentTags({
        "mlflow.experiment.databricksTraceDestinationPath": "reggie.mlflow_traces",
        "mlflow.experiment.databricksTraceSpanStorageTable": "reggie.mlflow_traces.demo_otel_spans",
      }),
      "reggie.mlflow_traces.demo",
    );
  });
});

describe("logFeedback", () => {
  it("posts assessments using the experiment's UC destination tag", async () => {
    delete process.env.MLFLOW_UC_TRACE_PREFIX;
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    process.env.DATABRICKS_WAREHOUSE_ID = "warehouse-1";
    const urls: string[] = [];
    const bodies: unknown[] = [];
    mock.method(
      globalThis,
      "fetch",
      async (...[input, init]: Parameters<typeof globalThis.fetch>) => {
        urls.push(String(input));
        if (String(input).includes("/api/2.0/mlflow/experiments/get?")) {
          return Response.json({
            experiment: {
              experiment_id: "123",
              tags: [
                {
                  key: "mlflow.experiment.databricksTraceDestinationPath",
                  value: "cat.schema.prefix",
                },
              ],
            },
          });
        }
        bodies.push(JSON.parse(String(init?.body ?? "{}")));
        return Response.json({ assessment_id: "a-1" });
      },
    );

    assert.equal(
      await logFeedback(workspaceClient(), {
        mode: "mlflow",
        traceId: "tr-abc",
        value: true,
        sourceId: "ada@example.com",
      }),
      "a-1",
    );
    assert.equal(
      urls[1],
      "https://workspace.example.com/api/4.0/mlflow/traces/cat.schema.prefix/abc/assessments?sql_warehouse_id=warehouse-1",
    );
    const body = bodies[0] as Record<string, unknown>;
    assert.deepEqual(
      {
        ...body,
        create_time: "<timestamp>",
        last_update_time: "<timestamp>",
      },
      {
        trace_id: "abc",
        assessment_name: "user_feedback",
        trace_location: {
          type: "UC_TABLE_PREFIX",
          uc_table_prefix: {
            catalog_name: "cat",
            schema_name: "schema",
            table_prefix: "prefix",
          },
        },
        source: { source_type: "HUMAN", source_id: "ada@example.com" },
        feedback: { value: true },
        create_time: "<timestamp>",
        last_update_time: "<timestamp>",
        valid: true,
      },
    );
    assert.match(String(body.create_time), /^\d{4}-\d{2}-\d{2}T/);
    assert.match(String(body.last_update_time), /^\d{4}-\d{2}-\d{2}T/);
  });

  it("keeps the V3 assessment contract for non-UC traces", async () => {
    process.env.MLFLOW_UC_TRACE_PREFIX = "";
    delete process.env.MLFLOW_EXPERIMENT_ID;
    process.env.DBX_TOOLS_CONFIG_DOTENV = "false";
    process.env.DBX_TOOLS_CONFIG_BUNDLE = "false";
    process.env.DBX_TOOLS_CONFIG_APP = "false";
    const requests: Array<{ url: string; body: unknown }> = [];
    mock.method(
      globalThis,
      "fetch",
      async (...[input, init]: Parameters<typeof globalThis.fetch>) => {
        requests.push({
          url: String(input),
          body: JSON.parse(String(init?.body ?? "{}")),
        });
        return Response.json({ assessment: { assessment_id: "a-2" } });
      },
    );

    assert.equal(
      await logFeedback(workspaceClient(), {
        mode: "mlflow",
        traceId: "tr-def",
        value: false,
        sourceId: "ada@example.com",
      }),
      "a-2",
    );
    assert.deepEqual(requests, [
      {
        url: "https://workspace.example.com/api/3.0/mlflow/traces/tr-def/assessments",
        body: {
          assessment: {
            trace_id: "tr-def",
            assessment_name: "user_feedback",
            source: { source_type: "HUMAN", source_id: "ada@example.com" },
            feedback: { value: false },
          },
        },
      },
    ]);
  });
});

describe("MLflow experiment manager link", () => {
  it("returns the experiment URL when the OBO client can read it", async () => {
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    mock.method(globalThis, "fetch", async (...[input]: Parameters<typeof globalThis.fetch>) => {
      if (String(input).endsWith("/api/2.0/mlflow/experiments/get?experiment_id=123")) {
        return Response.json({ experiment: { experiment_id: "123", name: "demo" } });
      }
      return new Response(null, { status: 404 });
    });

    assert.equal(
      await mlflowExperimentViewerUrl(workspaceClient()),
      "https://workspace.example.com/ml/experiments/123",
    );
  });

  it("omits the experiment URL when the OBO client cannot read it", async () => {
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    mock.method(globalThis, "fetch", async () => new Response(null, { status: 403 }));

    assert.equal(await mlflowExperimentViewerUrl(workspaceClient()), undefined);
  });

  it("returns the experiment URL for a manager through group permissions", async () => {
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    mock.method(globalThis, "fetch", async (...[input]: Parameters<typeof globalThis.fetch>) => {
      const url = String(input);
      if (url.endsWith("/api/2.0/preview/scim/v2/Me")) {
        return Response.json({
          userName: "viewer@example.com",
          groups: [{ display: "experiment-managers", value: "group-1" }],
        });
      }
      if (url.endsWith("/api/2.0/permissions/experiments/123")) {
        return Response.json({
          access_control_list: [
            {
              group_name: "experiment-managers",
              all_permissions: [{ permission_level: "CAN_MANAGE" }],
            },
          ],
        });
      }
      return new Response(null, { status: 404 });
    });

    assert.equal(
      await mlflowExperimentManagerUrl(workspaceClient()),
      "https://workspace.example.com/ml/experiments/123",
    );
  });

  it("omits the link when effective view access cannot be established", async () => {
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    mock.method(globalThis, "fetch", async (...[input]: Parameters<typeof globalThis.fetch>) => {
      const url = String(input);
      if (url.endsWith("/api/2.0/preview/scim/v2/Me")) {
        return Response.json({ userName: "viewer@example.com", groups: [] });
      }
      return Response.json({
        access_control_list: [
          {
            user_name: "viewer@example.com",
            all_permissions: [],
          },
        ],
      });
    });

    assert.equal(await mlflowExperimentManagerUrl(workspaceClient()), undefined);
  });

  it("uses the forwarded viewer identity when it has read access", async () => {
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    mock.method(globalThis, "fetch", async (...[input]: Parameters<typeof globalThis.fetch>) => {
      const url = String(input);
      if (url.endsWith("/api/2.0/preview/scim/v2/Me")) {
        return new Response(null, { status: 403 });
      }
      if (url.endsWith("/api/2.0/permissions/experiments/123")) {
        return Response.json({
          access_control_list: [
            {
              user_name: "viewer@example.com",
              all_permissions: [{ permission_level: "CAN_READ" }],
            },
          ],
        });
      }
      return new Response(null, { status: 404 });
    });

    assert.equal(
      await mlflowExperimentManagerUrl(workspaceClient(), { userName: "viewer@example.com" }),
      "https://workspace.example.com/ml/experiments/123",
    );
  });

  it("resolves a forwarded viewer id before checking experiment permissions", async () => {
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    mock.method(globalThis, "fetch", async (...[input]: Parameters<typeof globalThis.fetch>) => {
      const url = String(input);
      if (url.endsWith("/api/2.0/preview/scim/v2/Users/4739182178671968")) {
        return Response.json({
          id: "4739182178671968",
          userName: "viewer@example.com",
          groups: [{ display: "experiment-managers", value: "group-1" }],
        });
      }
      if (url.endsWith("/api/2.0/permissions/experiments/123")) {
        return Response.json({
          access_control_list: [
            {
              user_name: "viewer@example.com",
              all_permissions: [{ permission_level: "CAN_MANAGE" }],
            },
          ],
        });
      }
      return new Response(null, { status: 404 });
    });

    assert.equal(
      await mlflowExperimentManagerUrl(workspaceClient(), { userId: "4739182178671968" }),
      "https://workspace.example.com/ml/experiments/123",
    );
  });

  it("resolves a forwarded viewer's workspace groups through SCIM", async () => {
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    mock.method(globalThis, "fetch", async (...[input]: Parameters<typeof globalThis.fetch>) => {
      const url = String(input);
      if (url.includes("/api/2.0/preview/scim/v2/Users?filter=")) {
        return Response.json({
          Resources: [
            {
              userName: "viewer@example.com",
              groups: [{ display: "users", value: "group-users" }],
            },
          ],
        });
      }
      if (url.endsWith("/api/2.0/permissions/experiments/123")) {
        return Response.json({
          access_control_list: [
            {
              group_name: "users",
              all_permissions: [{ permission_level: "CAN_MANAGE" }],
            },
          ],
        });
      }
      return new Response(null, { status: 403 });
    });

    assert.equal(
      await mlflowExperimentManagerUrl(workspaceClient(), { userName: "viewer@example.com" }),
      "https://workspace.example.com/ml/experiments/123",
    );
  });

  it("does not infer workspace users access for an unverified tunnel identity", async () => {
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    mock.method(globalThis, "fetch", async (...[input]: Parameters<typeof globalThis.fetch>) => {
      const url = String(input);
      if (url.endsWith("/api/2.0/permissions/experiments/123")) {
        return Response.json({
          access_control_list: [
            {
              group_name: "users",
              all_permissions: [{ permission_level: "CAN_MANAGE" }],
            },
          ],
        });
      }
      return new Response(null, { status: 403 });
    });

    assert.equal(
      await mlflowExperimentManagerUrl(workspaceClient(), {
        userName: "reggie.pierce+test@databricks.com",
      }),
      undefined,
    );
  });

  it("uses the built-in users group only for a platform-authenticated workspace user", async () => {
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    mock.method(globalThis, "fetch", async (...[input]: Parameters<typeof globalThis.fetch>) => {
      const url = String(input);
      if (url.endsWith("/api/2.0/permissions/experiments/123")) {
        return Response.json({
          access_control_list: [
            {
              group_name: "users",
              all_permissions: [{ permission_level: "CAN_READ" }],
            },
          ],
        });
      }
      return new Response(null, { status: 403 });
    });

    assert.equal(
      await mlflowExperimentManagerUrl(workspaceClient(), {
        userName: "viewer@example.com",
        workspaceUser: true,
      }),
      "https://workspace.example.com/ml/experiments/123",
    );
  });
});

describe("MLflow experiment lookup deadline", () => {
  /** Run one lookup against requests that never answer, then expire its shared deadline. */
  async function expire(
    pendingRequests: number,
    run: (client: WorkspaceClientLike) => Promise<unknown>,
  ): Promise<{ result: unknown; signals: AbortSignal[] }> {
    const deadline = new AbortController();
    const timer = mock.method(AbortSignal, "timeout", () => deadline.signal);
    const signals: AbortSignal[] = [];
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    mock.method(globalThis, "fetch", (...[input, init]: Parameters<typeof globalThis.fetch>) => {
      signals.push(init!.signal!);
      if (String(input).includes("/experiments/get-by-name?")) {
        return Promise.resolve(Response.json({ experiment: { experiment_id: "123" } }));
      }
      if (signals.length === pendingRequests) entered();
      return new Promise<Response>(() => undefined);
    });
    const pending = run(workspaceClient());
    await started;
    assert.equal(timer.mock.callCount(), 1);
    assert.ok(signals.every((signal) => signal === deadline.signal));
    deadline.abort(new DOMException("deadline", "TimeoutError"));
    return { result: await pending, signals };
  }

  afterEach(() => mock.restoreAll());

  it("shares one deadline across experiment name, SCIM and permission lookups", async () => {
    delete process.env.MLFLOW_EXPERIMENT_ID;
    process.env.MLFLOW_EXPERIMENT_NAME = "/Shared/demo";
    process.env.DBX_TOOLS_CONFIG_DOTENV = "false";
    process.env.DBX_TOOLS_CONFIG_BUNDLE = "false";
    process.env.DBX_TOOLS_CONFIG_APP = "false";
    const { result, signals } = await expire(3, (client) => mlflowExperimentManagerUrl(client));
    assert.equal(result, undefined);
    assert.equal(signals.length, 3);
    assert.ok(signals.every((signal) => signal.aborted));
  });

  it("reports the viewer link as unavailable", async () => {
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    const { result } = await expire(1, (client) => mlflowExperimentViewerUrl(client));

    assert.equal(result, undefined);
  });

  it("leaves the trace prefix unresolved and uncached", async () => {
    process.env.MLFLOW_EXPERIMENT_ID = "123";
    delete process.env.MLFLOW_UC_TRACE_PREFIX;
    for (const key of originalUcSegments.keys()) delete process.env[key];
    const { result } = await expire(1, (client) => mlflowUcTracePrefix(client));
    assert.equal(result, undefined);

    mock.restoreAll();
    mock.method(globalThis, "fetch", async () =>
      Response.json({
        experiment: {
          experiment_id: "123",
          tags: { "mlflow.experiment.databricksTraceDestinationPath": "cat.schema.prefix" },
        },
      }),
    );
    assert.equal(await mlflowUcTracePrefix(workspaceClient()), "cat.schema.prefix");
  });
});

function workspaceClient(): WorkspaceClientLike {
  return {
    getHost: async () => new URL("https://workspace.example.com"),
    authenticate: async (headers: Headers) => headers.set("authorization", "Bearer test-token"),
  } as unknown as WorkspaceClientLike;
}

function restoreEnvironment(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
