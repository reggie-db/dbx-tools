import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { logger } from "@dbx-tools/shared-core";
import type { CodeModeTransport } from "@mastra/core/tools";
import {
  CodeModeTransportError,
  resolveCodeModeTransport,
  supportsIsolatedVm,
  supportsQuickJs,
  tryCodeModeProvider,
  type CodeModeTransportLoaders,
} from "../src/transport.ts";

class FakeQuickJs {
  readonly kind = "quickjs";
}

const fake = (transport: unknown) => transport as CodeModeTransport;
const quickJsLoaders = (
  overrides: Partial<CodeModeTransportLoaders> = {},
): CodeModeTransportLoaders => ({
  isolatedVm: async () => {
    throw new Error("isolated-vm is not installed");
  },
  quickJs: async () => ({ QuickJsCodeModeTransport: class extends FakeQuickJs {} as never }),
  ...overrides,
});
const options = (loaders: CodeModeTransportLoaders) => ({
  logger: logger("test:code-mode"),
  loaders,
});

describe("Code Mode transport", () => {
  it("reports runtime support", () => {
    assert.equal(supportsQuickJs(), true);
    assert.equal(typeof supportsIsolatedVm(), "boolean");
  });

  it("auto falls back to QuickJS when isolated-vm is unsupported", async () => {
    const resolved = await resolveCodeModeTransport("auto", options(quickJsLoaders()));
    assert.equal(resolved?.provider, "quickjs");
    assert.ok(fake(resolved?.transport));
  });

  it("an explicit provider fails with install guidance when its module is missing", async () => {
    await assert.rejects(
      resolveCodeModeTransport(
        "quickjs",
        options(
          quickJsLoaders({
            quickJs: async () => {
              throw new Error("Cannot find package");
            },
          }),
        ),
      ),
      (error: unknown) =>
        error instanceof CodeModeTransportError &&
        error.failure.category === "dependency-unavailable" &&
        error.message.includes("bun add @mastra/quickjs"),
    );
  });

  it("an explicit provider on an unsupported runtime reports unsupported-runtime", async () => {
    await assert.rejects(
      resolveCodeModeTransport("isolated-vm", options(quickJsLoaders())),
      (error: unknown) =>
        error instanceof CodeModeTransportError && error.failure.category === "unsupported-runtime",
    );
  });

  it("auto resolves to undefined when no provider is usable", async () => {
    const resolved = await resolveCodeModeTransport(
      "auto",
      options(
        quickJsLoaders({
          quickJs: async () => {
            throw new Error("missing");
          },
        }),
      ),
    );
    assert.equal(resolved, undefined);
  });

  it("reports construction failures", async () => {
    const result = await tryCodeModeProvider(
      "quickjs",
      quickJsLoaders({
        quickJs: async () => ({
          QuickJsCodeModeTransport: class {
            constructor() {
              throw new Error("wasm failed");
            }
          } as never,
        }),
      }),
    );
    assert.ok("category" in result && result.category === "construction-failed");
  });
});
