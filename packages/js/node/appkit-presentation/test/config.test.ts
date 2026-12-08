import { afterEach, describe, expect, it } from "bun:test";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  PRESENTATION_CONFIG_SCHEMA,
  PresentationPluginOptionsSchema,
  resolvePresentationPluginOptions,
} from "../src/config.ts";
import { PresentationPlugin } from "../src/plugin.ts";

const STORAGE_ENV = "DBX_TOOLS_PRESENTATION_STORAGE_ROOT";
const SERVER_ENV = "DBX_TOOLS_PRESENTATION_NATIVE_SERVER_URL";
const originalStorage = process.env[STORAGE_ENV];
const originalServer = process.env[SERVER_ENV];

afterEach(() => {
  if (originalStorage === undefined) delete process.env[STORAGE_ENV];
  else process.env[STORAGE_ENV] = originalStorage;
  if (originalServer === undefined) delete process.env[SERVER_ENV];
  else process.env[SERVER_ENV] = originalServer;
});

describe("presentation plugin configuration", () => {
  it("publishes the serialized options through the native AppKit manifest boundary", () => {
    expect(PresentationPlugin.manifest.config?.schema).toEqual(PRESENTATION_CONFIG_SCHEMA);
    expect(PRESENTATION_CONFIG_SCHEMA).toMatchObject({
      type: "object",
      additionalProperties: false,
      properties: {
        storageRoot: { type: "string" },
        nativeServerUrl: { type: "string", format: "uri" },
      },
    });
  });

  it("resolves explicit values before scoped environment values and defaults storage beside the template collection", () => {
    const cwd = join(tmpdir(), "presentation-config-cwd");
    const deckDirectory = join(tmpdir(), "presentation-template", "default");
    process.env[STORAGE_ENV] = join(tmpdir(), "presentation-env-storage");

    const explicit = resolvePresentationPluginOptions(
      {
        storageRoot: join(tmpdir(), "presentation-explicit-storage"),
      },
      { cwd, deckDirectory },
    );
    expect(explicit.storageRoot).toBe(join(tmpdir(), "presentation-explicit-storage"));

    const environment = resolvePresentationPluginOptions({}, { cwd, deckDirectory });
    expect(environment.storageRoot).toBe(join(tmpdir(), "presentation-env-storage"));

    delete process.env[STORAGE_ENV];
    expect(resolvePresentationPluginOptions({}, { cwd, deckDirectory })).toEqual({
      storageRoot: join(tmpdir(), "presentation-template"),
    });
  });

  it("resolves a loopback external server without accepting remote or ambiguous URLs", () => {
    const source = {
      cwd: join(tmpdir(), "presentation-config-cwd"),
      deckDirectory: join(tmpdir(), "presentation-template", "default"),
    };
    process.env[SERVER_ENV] = "http://127.0.0.1:51451/api/presentation/native/";
    expect(resolvePresentationPluginOptions({}, source).nativeServerUrl?.href).toBe(
      process.env[SERVER_ENV],
    );
    expect(
      resolvePresentationPluginOptions({ nativeServerUrl: "http://localhost:3900/native/" }, source)
        .nativeServerUrl?.href,
    ).toBe("http://localhost:3900/native/");

    for (const nativeServerUrl of [
      "https://127.0.0.1:3900/native/",
      "http://example.com/native/",
      "http://user:secret@127.0.0.1:3900/native/",
      "http://127.0.0.1:3900/native/?user=alice",
      "http://127.0.0.1:3900/native/#fragment",
      "http://127.0.0.1:3900/native",
    ]) {
      expect(() => resolvePresentationPluginOptions({ nativeServerUrl }, source)).toThrow();
    }
  });
});
