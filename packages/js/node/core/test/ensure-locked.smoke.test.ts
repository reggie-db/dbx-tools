import { describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";

import { ensureLocked } from "../src/ensure-locked.ts";

describe("ensureLocked", () => {
  test("installs once for concurrent callers", async () => {
    let present = false;
    let installs = 0;
    const key = randomUUID();
    const run = () =>
      ensureLocked({
        key,
        check: () => present,
        install: async () => {
          installs += 1;
          await Promise.resolve();
          present = true;
        },
      });
    const outcomes = await Promise.all([run(), run(), run()]);
    expect(installs).toBe(1);
    expect(outcomes.filter((outcome) => outcome === "present")).toHaveLength(2);
  });

  test("does not install when declined and allows a retry after failure", async () => {
    let present = false;
    const key = randomUUID();
    const check = () => present;
    expect(
      await ensureLocked({ key, check, when: async () => false, install: () => (present = true) }),
    ).toBe("declined");
    await expect(
      ensureLocked({
        key,
        check,
        install: () => {
          throw new Error("download failed");
        },
      }),
    ).rejects.toThrow("download failed");
    await expect(ensureLocked({ key, check, install: () => undefined })).rejects.toThrow(
      "did not produce",
    );
    expect(await ensureLocked({ key, check, install: () => (present = true) })).toBe("installed");
  });
});
