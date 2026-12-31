import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MessageStatusSchema } from "@dbx-tools/shared-genie";
import { z } from "zod";

import {
  AgentStatusPartDataSchema,
  AskGenieDoneEventSchema,
  GenieWriterEventSchema,
  MastraClientConfigSchema,
  ModelRoutePartDataSchema,
  WorkspaceIndicatorResponseSchema,
} from "../src/wire.ts";

describe("development workspace indicator", () => {
  it("requires the server to explicitly offer the indicator", () => {
    const config = { basePath: "/api/mastra", defaultAgent: "support", agents: ["support"] };
    assert.equal(MastraClientConfigSchema.parse(config).workspaceIndicator, false);
    assert.equal(
      MastraClientConfigSchema.parse({ ...config, workspaceIndicator: true }).workspaceIndicator,
      true,
    );
  });

  it("accepts a workspace or profile label and rejects an empty token", () => {
    assert.deepEqual(WorkspaceIndicatorResponseSchema.parse({ label: "RACETRAC-DEV" }), {
      label: "RACETRAC-DEV",
    });
    assert.deepEqual(WorkspaceIndicatorResponseSchema.parse({ label: null }), { label: null });
    assert.equal(WorkspaceIndicatorResponseSchema.safeParse({ label: "" }).success, false);
  });
});

describe("foreground agent status", () => {
  it("validates lifecycle updates independently of tool-call ids", () => {
    for (const status of AgentStatusPartDataSchema.shape.status.options) {
      assert.equal(
        AgentStatusPartDataSchema.parse({ id: "discovery", label: "Discovering skills", status })
          .status,
        status,
      );
    }
    assert.equal(
      AgentStatusPartDataSchema.safeParse({ id: "", label: "Discovery", status: "running" })
        .success,
      false,
    );
    assert.equal(
      AgentStatusPartDataSchema.safeParse({
        id: "discovery",
        label: "Discovery",
        status: "unknown",
      }).success,
      false,
    );
  });
});

const EVENT = {
  type: "ask_genie_done",
  spaceId: "space",
  statementIds: [],
  status: "COMPLETED",
};

describe("Genie completion event status", () => {
  it("validates the declared Genie status vocabulary through its owner", () => {
    for (const option of MessageStatusSchema.options) {
      const status = option.value;
      assert.equal(AskGenieDoneEventSchema.parse({ ...EVENT, status }).status, status);
    }
    for (const status of ["unknown", "", 42, null, undefined]) {
      assert.throws(() => AskGenieDoneEventSchema.parse({ ...EVENT, status }));
      assert.throws(() => GenieWriterEventSchema.parse({ ...EVENT, status }));
    }
  });

  it("can publish a JSON schema for the status instead of an opaque custom validator", () => {
    const schema = z.toJSONSchema(AskGenieDoneEventSchema);
    assert.deepEqual(schema.properties?.status, {
      anyOf: MessageStatusSchema.options.map((option) => ({
        type: "string",
        const: option.value,
      })),
      description: AskGenieDoneEventSchema.shape.status.description,
    });
  });
});

describe("model route selections", () => {
  it("preserves AI Decide and concrete selection metadata at the wire boundary", () => {
    for (const selection of [
      "ai-decide",
      "explicit",
      "fuzzy-match",
      "unmatched",
      "tier",
      "fallback",
    ]) {
      assert.equal(
        ModelRoutePartDataSchema.parse({ model: "concrete-model", selection }).selection,
        selection,
      );
    }
    assert.equal(
      ModelRoutePartDataSchema.safeParse({ model: "concrete-model", selection: "smart-router" })
        .success,
      false,
    );
    assert.equal(
      ModelRoutePartDataSchema.safeParse({ model: "concrete-model", selection: "unknown" }).success,
      false,
    );
    assert.equal(
      ModelRoutePartDataSchema.safeParse({
        model: "concrete-model",
        selection: "ai-decide",
        extra: true,
      }).success,
      false,
    );
  });
});
