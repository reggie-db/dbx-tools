import { once } from "node:events";
import type { AddressInfo } from "node:net";
import {
  CacheManager,
  type CallerContext,
  runInCallerContext,
  type WorkspaceClient,
} from "@databricks/appkit";
import {
  createTestPluginContext,
  mockServiceContext,
  useTestCache,
} from "@databricks/appkit/testing";
import { type BrandHistoryEntry, GENERATOR_ROUTES } from "@dbx-tools/shared-generator";
import express from "express";
import { describe, expect, it, vi } from "vitest";

import { brand } from "./fixtures.ts";
import { updateBrandHistory } from "../src/brand-history.ts";
import { GeneratorPlugin } from "../src/plugin.ts";

/** Write the list where a chat tool running inside `userId`'s AppKit scope put it. */
function seedAsCaller(plugin: GeneratorPlugin, userId: string, brands: BrandHistoryEntry[]) {
  const caller: CallerContext = {
    client: {} as WorkspaceClient,
    principal: { type: "user", userId },
    workspaceId: Promise.resolve("1"),
  };
  const { brandHistoryKey } = plugin as unknown as { brandHistoryKey(user: string): string };
  return runInCallerContext(caller, async () => {
    const cache = CacheManager.getInstanceSync();
    await cache.set(brandHistoryKey.call(plugin, userId), { brands }, { ttl: 60 });
  });
}

describe("saved brand page route", () => {
  useTestCache();

  it("shares the local saved list with anonymous callers only in development", async () => {
    const context = mockServiceContext({});
    const plugin = await createTestPluginContext().attach(new GeneratorPlugin({}));
    const { brandHistoryUser } = plugin as unknown as {
      brandHistoryUser(request: { header(name: string): string | undefined }): string;
    };
    const anonymous = { header: () => undefined };
    try {
      vi.stubEnv("NODE_ENV", "production");
      expect(() => brandHistoryUser.call(plugin, anonymous)).toThrow(/signed-in user/);
      vi.stubEnv("NODE_ENV", "development");
      expect(brandHistoryUser.call(plugin, anonymous)).toBe("development");
    } finally {
      vi.unstubAllEnvs();
      context.restore();
    }
  });

  it("lists a brand chat saved under the signed-in user's own key", async () => {
    const context = mockServiceContext({});
    const fixture = createTestPluginContext();
    const plugin = await fixture.attach(new GeneratorPlugin({}));
    const app = express();
    const router = express.Router();
    plugin.injectRoutes(router);
    app.use("/api/generator", router);
    const server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    try {
      const { port } = server.address() as AddressInfo;
      const list = async (headers: Record<string, string>) => {
        const response = await fetch(
          `http://127.0.0.1:${port}/api/generator${GENERATOR_ROUTES.brandHistory}`,
          { headers },
        );
        expect(response.status).toBe(200);
        const body = (await response.json()) as { brands: BrandHistoryEntry[] };
        return body.brands.map((entry) => entry.request.name);
      };
      const ada = { "x-forwarded-access-token": "user-token", "x-forwarded-user": "ada" };
      expect(await list(ada)).toEqual([]);
      // The key the chat tools used: AppKit's prefix for this caller, then the same user.
      const stranded = updateBrandHistory([], { name: "Samsung" }, brand, 12);
      await seedAsCaller(plugin, "ada", stranded);
      expect(await list(ada)).toEqual(["Samsung"]);
      expect(await list({ "x-forwarded-user": "ada" })).toEqual(["Samsung"]);
      expect(await list({ "x-forwarded-user": "bob" })).toEqual([]);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      context.restore();
    }
  });
});
