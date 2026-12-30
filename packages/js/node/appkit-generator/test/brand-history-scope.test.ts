import { type CallerContext, runInCallerContext, type WorkspaceClient } from "@databricks/appkit";
import { useTestCache } from "@databricks/appkit/testing";
import type { BrandHistoryEntry } from "@dbx-tools/shared-generator";
import { describe, expect, it } from "vitest";

import { brand } from "./fixtures.ts";
import { updateBrandHistory } from "../src/brand-history.ts";
import { GeneratorPlugin } from "../src/plugin.ts";

/** Storage members of the plugin. Page routes call them outside a caller scope. */
interface BrandStore {
  readBrandHistory(userKey: string): Promise<BrandHistoryEntry[]>;
  writeBrandHistory(
    userKey: string,
    update: (current: BrandHistoryEntry[]) => BrandHistoryEntry[],
  ): Promise<BrandHistoryEntry[]>;
  brandHistoryKey(userKey: string): string;
}

const save = (name: string, at: string) => (current: BrandHistoryEntry[]) =>
  updateBrandHistory(current, { name }, brand, 12, new Date(at));
const names = (entries: BrandHistoryEntry[]) => entries.map((entry) => entry.request.name);
const alice: CallerContext = {
  client: {} as WorkspaceClient,
  principal: { type: "user", userId: "alice", userEmail: "alice@example.com" },
  workspaceId: Promise.resolve("1"),
};
/** Run as chat tools do, inside the signed-in caller's AppKit scope. */
const asAlice = <T>(fn: () => Promise<T>) => runInCallerContext(alice, fn);

describe("saved brand storage", () => {
  const cache = useTestCache();
  const store = () => new GeneratorPlugin({}) as unknown as BrandStore;

  it("is one list for chat tools and the Brand page", async () => {
    const plugin = store();
    await asAlice(() => plugin.writeBrandHistory("alice", save("From chat", "2026-12-02")));
    expect(names(await plugin.readBrandHistory("alice"))).toEqual(["From chat"]);
    await plugin.writeBrandHistory("alice", save("From page", "2026-12-03"));
    expect(names(await asAlice(() => plugin.readBrandHistory("alice")))).toEqual([
      "From page",
      "From chat",
    ]);
    expect(await plugin.readBrandHistory("bob")).toEqual([]);
  });

  it("uses the page's local owner for anonymous chat in development", async () => {
    const plugin = store() as BrandStore & Pick<GeneratorPlugin, "executeAgentTool">;
    Object.assign(plugin, { operations: {} });
    await plugin.writeBrandHistory("development", save("From page", "2026-12-03"));
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = "development";
    try {
      const listed = await plugin.executeAgentTool("list_brands", {}, undefined, {
        applicationUserId: null,
        resourceId: "service-user-id",
      });
      expect(listed).toMatchObject([{ name: brand.brand.name }]);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it("moves brands chat saved under the caller's own key into that list", async () => {
    const plugin = store();
    await plugin.writeBrandHistory("alice", save("From page", "2026-12-03"));
    const callerKey = await asAlice(async () => {
      const key = plugin.brandHistoryKey("alice");
      await cache.current.set(key, { brands: save("Stranded", "2026-12-04")([]) }, { ttl: 60 });
      return key;
    });
    expect(callerKey).not.toBe(plugin.brandHistoryKey("alice"));
    expect(names(await asAlice(() => plugin.readBrandHistory("alice")))).toEqual([
      "Stranded",
      "From page",
    ]);
    expect(names(await plugin.readBrandHistory("alice"))).toEqual(["Stranded", "From page"]);
    expect(await cache.current.get(callerKey)).toBeNull();
  });
});
