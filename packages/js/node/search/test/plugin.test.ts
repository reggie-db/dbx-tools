import assert from "node:assert/strict";
import { describe, it } from "node:test";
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
