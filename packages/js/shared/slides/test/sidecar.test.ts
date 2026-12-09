import { describe, expect, it } from "bun:test";
import { SlidesSidecarOptionsSchema } from "../src/sidecar.ts";

describe("slides sidecar launch contract", () => {
  it("normalizes launch settings and preserves unrelated arguments", () => {
    expect(
      SlidesSidecarOptionsSchema.parse({ cwd: " /app/slides ", args: ["--deck", "decks"] }),
    ).toEqual({
      cwd: "/app/slides",
      task: "server",
      args: ["--deck", "decks"],
      postgresSchema: "dbx_slides",
      startupTimeoutMs: 60_000,
    });
  });
  it("rejects managed-target overrides and unknown or unusable settings", () => {
    for (const arg of [
      "--",
      "--port",
      "--port=9000",
      "--base-path=/elsewhere",
      "--file-storage-dir",
      "--file-storage-dir=/elsewhere",
      "--postgres-connection-endpoint",
      "--postgres-connection-bearer-token=secret",
      "--postgres-schema",
      "--postgres-schema=public",
    ]) {
      expect(SlidesSidecarOptionsSchema.safeParse({ cwd: "/app", args: [arg] }).success).toBe(
        false,
      );
    }
    for (const value of [
      { cwd: " " },
      { cwd: "/app", task: " " },
      { cwd: "/app", startupTimeoutMs: 0 },
      { cwd: "/app", bearerToken: "secret" },
      { cwd: "/app", postgresSchema: "" },
      { cwd: "/app", postgresSchema: "public.table" },
      { cwd: "/app", postgresSchema: "x".repeat(64) },
    ]) {
      expect(SlidesSidecarOptionsSchema.safeParse(value).success).toBe(false);
    }
  });
  it("accepts a host-selected dedicated schema", () => {
    expect(
      SlidesSidecarOptionsSchema.parse({
        cwd: "/app",
        postgresSchema: " presentation_storage ",
      }).postgresSchema,
    ).toBe("presentation_storage");
  });
});
