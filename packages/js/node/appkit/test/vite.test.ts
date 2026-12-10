import assert from "node:assert/strict";
import * as native from "@databricks/appkit";
import { createMockWorkspaceClient, createTestPlugin } from "@databricks/appkit/testing";
import { createLogger, resolveConfig } from "vite";
import { afterEach, describe, it, vi } from "vitest";
import { appkit } from "../index.ts";
import { appVite } from "../src/_vite.ts";

vi.mock("@databricks/appkit", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@databricks/appkit")>();
  return { ...actual, createApp: vi.fn(actual.createApp) };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("createApp Vite development configuration", () => {
  it.each(["development", "production"])(
    "registers the Vite contribution regardless of environment: %s",
    async (environment) => {
      vi.stubEnv("NODE_ENV", environment);
      const boot = vi
        .mocked(native.createApp)
        .mockResolvedValue({} as Awaited<ReturnType<typeof native.createApp>>);
      try {
        await appkit.createApp({
          plugins: [native.server()],
          client: createMockWorkspaceClient(),
          autoConfigure: false,
          debug: false,
          cache: { enabled: false },
        });
        const plugins = boot.mock.calls.at(-1)?.[0]?.plugins ?? [];
        const registered = plugins.filter((entry) => entry.plugin === appVite().plugin);
        assert.equal(registered.length, 1);
      } finally {
        boot.mockRestore();
      }
    },
  );

  it.each([undefined, "info", "warn", "error"])(
    "silences native Vite logging outside debug: %s",
    async (level) => {
      vi.stubEnv("LOG_LEVEL", level);
      const plugin = createTestPlugin(appVite);
      const config = await resolveConfig(
        { configFile: false, plugins: plugin.vitePlugins(), logLevel: "info" },
        "serve",
      );
      assert.equal(config.logLevel, "silent");
      const info = vi.spyOn(console, "log").mockImplementation(() => undefined);
      const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
      const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
      config.logger.info("vite info");
      config.logger.warn("vite warning");
      config.logger.error("vite error");
      assert.equal(info.mock.calls.length, 0);
      assert.equal(warn.mock.calls.length, 0);
      assert.equal(error.mock.calls.length, 0);
    },
  );

  it("preserves application logging when debug is enabled", async () => {
    vi.stubEnv("LOG_LEVEL", "debug");
    const plugin = createTestPlugin(appVite);
    const logger = createLogger("warn");
    const config = await resolveConfig(
      {
        configFile: false,
        plugins: plugin.vitePlugins(),
        logLevel: "warn",
        customLogger: logger,
      },
      "serve",
    );
    assert.equal(config.logLevel, "warn");
    assert.equal(config.logger, logger);
  });

  it("leaves standalone build logging unchanged", async () => {
    vi.stubEnv("LOG_LEVEL", "info");
    const plugin = createTestPlugin(appVite);
    const logger = createLogger("warn");
    const config = await resolveConfig(
      {
        configFile: false,
        plugins: plugin.vitePlugins(),
        logLevel: "warn",
        customLogger: logger,
      },
      "build",
    );
    assert.equal(config.logLevel, "warn");
    assert.equal(config.logger, logger);
  });
});
