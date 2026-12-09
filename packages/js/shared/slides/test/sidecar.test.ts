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
    ]) {
      expect(SlidesSidecarOptionsSchema.safeParse(value).success).toBe(false);
    }
  });
});
