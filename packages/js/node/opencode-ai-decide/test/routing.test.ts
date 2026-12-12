import assert from "node:assert/strict";

import { describe, it } from "node:test";
import type { OpenCodeStoredMessage } from "../src/messages.ts";
import {
  CodeAffinitySchema,
  reuseAffinity,
  routingTurn,
  selectorObjective,
  type CodeAffinity,
} from "../src/routing.ts";

const affinity: CodeAffinity = {
  selector: "auto",
  turn: "user-1",
  model: "databricks-gpt-test",
  reasoningEffort: "high",
};

describe("OpenCode routing affinity", () => {
  it("validates persisted affinity with the shared decision and effort contracts", () => {
    const stored = {
      ...affinity,
      observation: {
        selectedModel: affinity.model,
        objective: "automatic",
        route: affinity.model,
        preparationMs: 0,
        routerMs: 0,
      },
    };
    assert.deepEqual(CodeAffinitySchema.parse(stored), stored);
    assert.equal(
      CodeAffinitySchema.safeParse({ ...affinity, reasoningEffort: "unsupported" }).success,
      false,
    );
    assert.equal(
      CodeAffinitySchema.safeParse({
        ...stored,
        observation: { ...stored.observation, objective: "unsupported" },
      }).success,
      false,
    );
    assert.equal(CodeAffinitySchema.safeParse({ ...stored, unexpected: true }).success, false);
  });

  it("reuses affinity according to session, turn, adaptive, and step modes", () => {
    assert.equal(reuseAffinity(affinity, "auto", "user-2", "session"), affinity);
    assert.equal(reuseAffinity(affinity, "auto", "user-1", "turn"), affinity);
    assert.equal(reuseAffinity(affinity, "auto", "user-1", "adaptive"), affinity);
    assert.equal(reuseAffinity(affinity, "auto", "user-2", "turn"), undefined);
    assert.equal(reuseAffinity(affinity, "auto", "user-2", "adaptive"), undefined);
    assert.equal(reuseAffinity(affinity, "auto", "user-1", "step"), undefined);
    assert.equal(reuseAffinity(affinity, "elite", "user-1", "session"), undefined);
  });

  it("uses the latest persisted user message as the clean turn boundary", () => {
    const messages = [
      user("user-1", "First request"),
      user("user-2", "Continue with the migration"),
    ] satisfies OpenCodeStoredMessage[];
    assert.equal(routingTurn(messages), "user-2");
    assert.equal(routingTurn([]), "no-user");
  });

  it("maps every public selector to the shared objective", () => {
    assert.equal(selectorObjective("auto"), "automatic");
    assert.equal(selectorObjective("prophet"), "maximum");
    assert.equal(selectorObjective("elite"), "advanced");
    assert.equal(selectorObjective("jackal"), "fast");
    assert.equal(selectorObjective("grunt"), "economy");
    assert.equal(selectorObjective("unknown"), undefined);
  });
});

function user(id: string, text: string): OpenCodeStoredMessage {
  return {
    id,
    type: "user",
    time: { created: 1 },
    text,
  };
}
