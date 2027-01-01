import { describe, expect, test } from "bun:test";

import { create, createAsync } from "../src/predicate.ts";

describe("predicate", () => {
  test("rejects a promise result in a synchronous predicate", () => {
    const asyncCheck = create<number>(async () => false);
    expect(() => asyncCheck(1)).toThrow(/createAsync/);
    expect(() => create<number>(() => true).and(async () => false)(1)).toThrow(/createAsync/);
  });

  test("composes synchronous and asynchronous checks", async () => {
    const positive = create<number>((value) => value > 0);
    const even = async (value: number) => value % 2 === 0;
    const both = createAsync(positive).and(even);
    expect(await both(2)).toBe(true);
    expect(await both(3)).toBe(false);
    expect(await both(-2)).toBe(false);
    expect(await both.negate()(3)).toBe(true);
    expect(await createAsync(even).or(positive)(3)).toBe(true);
  });

  test("runs operands in order and stops once the result is known", async () => {
    const calls: string[] = [];
    const record = (name: string, result: boolean) => async () => {
      calls.push(name);
      return result;
    };
    await createAsync(record("a", true)).and(record("b", false), record("c", true))(undefined);
    await createAsync(record("d", false)).or(record("e", true), record("f", false))(undefined);
    expect(calls).toEqual(["a", "b", "d", "e"]);
  });

  test("propagates rejections", async () => {
    const failing = createAsync<number>(async () => Promise.reject(new Error("boom")));
    await expect(failing(1)).rejects.toThrow("boom");
  });
});
