import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SEARCH_ROUTES } from "@dbx-tools/shared-search";
import type { SearchReadBackend } from "../src/client.ts";
import { SearchPlugin } from "../src/plugin.ts";

function backend(requiresUserContext: boolean): SearchReadBackend {
  return {
    supportsLifecycle: requiresUserContext,
    requiresUserContext,
    async search(index, query) {
      return { index, query, hits: [], count: 0 };
    },
  };
}

describe("search plugin routes", () => {
  it("answers invalid input with 400", async () => {
    const instance = new SearchPlugin({ index: "main.docs.idx" });
    Object.assign(instance, { resolveProviderBackend: () => backend(false) });
    const routes = new Map<string, (req: unknown, res: unknown) => Promise<void>>();
    const add = (path: string, handler: (req: unknown, res: unknown) => Promise<void>) =>
      routes.set(path, handler);
    instance.injectRoutes({ get: add, post: add } as never);
    let status = 200;
    let body: { error?: string } = {};
    const res = {
      status: (code: number) => ((status = code), res),
      json: (value: { error?: string }) => (body = value),
    };
    await routes.get(SEARCH_ROUTES.universal)!({ body: { query: 7 } }, res);
    assert.equal(status, 400);
    assert.match(body.error ?? "", /query/);
  });
});

describe("search plugin tool policy", () => {
  it("resolves the provider before AppKit snapshots tool annotations", () => {
    const instance = new SearchPlugin({
      indexes: [{ name: "docs", alias: "docs" }],
    });
    let resolutions = 0;
    Object.assign(instance, {
      resolveProviderBackend() {
        resolutions += 1;
        return backend(false);
      },
    });

    const search = instance.getAgentTools().find((definition) => definition.name === "search");

    assert.equal(search?.annotations?.requiresUserContext, false);
    assert.equal(resolutions, 1);
    instance.getAgentTools();
    assert.equal(resolutions, 1);
  });
});
