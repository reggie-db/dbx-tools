import assert from "node:assert/strict";
import { createMockRouter } from "@databricks/appkit/testing";
import { describe, it, vi } from "vitest";

import { AiDecideRouterService } from "../src/ai-decide.ts";
import { ModelGateway } from "../src/gateway.ts";
import { ModelGatewayPlugin } from "../src/plugin.ts";
import { DatabricksModelRegistry } from "../src/registry.ts";
import { SmartRouterService } from "../src/smart-router.ts";

describe("ModelGatewayPlugin", () => {
  it("registers every compatibility route through AppKit", () => {
    const { router, handlers } = createMockRouter();
    const plugin = new ModelGatewayPlugin({});

    plugin.injectRoutes(router);

    assert.deepEqual(Object.keys(handlers), [
      "GET:/healthz",
      "GET:/v1/models",
      "POST:/v1/chat/completions",
      "POST:/v1/responses",
      "POST:/v1/messages",
      "POST:/v1/embeddings",
      "GET:/v1/ai-decide/decisions/:decisionId",
      "GET:/v1/ai-decide/sessions/:sessionId",
      "POST:/v1/ai-decide/sessions/:sessionId/upgrade",
    ]);
    assert.deepEqual(plugin.getEndpoints(), {
      health: "/api/model-gateway/healthz",
      models: "/api/model-gateway/v1/models",
      chatCompletions: "/api/model-gateway/v1/chat/completions",
      responses: "/api/model-gateway/v1/responses",
      messages: "/api/model-gateway/v1/messages",
      embeddings: "/api/model-gateway/v1/embeddings",
      aiDecideDecision: "/api/model-gateway/v1/ai-decide/decisions/:decisionId",
      aiDecideSession: "/api/model-gateway/v1/ai-decide/sessions/:sessionId",
      aiDecideUpgrade: "/api/model-gateway/v1/ai-decide/sessions/:sessionId/upgrade",
    });
  });

  it("publishes a beta manifest without static workspace resources", () => {
    assert.equal(ModelGatewayPlugin.manifest.name, "modelGateway");
    assert.equal(ModelGatewayPlugin.manifest.stability, "beta");
    assert.deepEqual(ModelGatewayPlugin.manifest.resources, {
      required: [],
      optional: [],
    });
  });

  it("closes owned catalog and probe resources once during repeated shutdown", async () => {
    const catalog = vi.spyOn(DatabricksModelRegistry.prototype, "close").mockResolvedValue();
    const smartRouter = vi
      .spyOn(SmartRouterService.prototype, "dispose")
      .mockImplementation(() => {});
    const aiDecide = vi
      .spyOn(AiDecideRouterService.prototype, "dispose")
      .mockImplementation(() => {});
    try {
      const plugin = new ModelGatewayPlugin({});
      await Promise.all([plugin.shutdown(), plugin.shutdown()]);
      assert.equal(catalog.mock.calls.length, 1);
      assert.equal(smartRouter.mock.calls.length, 1);
      assert.equal(aiDecide.mock.calls.length, 1);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it("leaves injected services and registries under their caller's ownership", async () => {
    const aiDecide = new AiDecideRouterService();
    const service = new SmartRouterService();
    const registry = new DatabricksModelRegistry();
    const catalog = vi.spyOn(registry, "close");
    const smartRouter = vi.spyOn(service, "dispose");
    const aiDispose = vi.spyOn(aiDecide, "dispose");
    try {
      const gateway = new ModelGateway(
        { aiDecideService: aiDecide, smartRouterService: service },
        registry,
      );
      await gateway.close();
      assert.equal(catalog.mock.calls.length, 0);
      assert.equal(smartRouter.mock.calls.length, 0);
      assert.equal(aiDispose.mock.calls.length, 0);
    } finally {
      vi.restoreAllMocks();
      service.dispose();
      aiDecide.dispose();
      await registry.close();
    }
  });
});
