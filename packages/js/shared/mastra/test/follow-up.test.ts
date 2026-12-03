import { describe, expect, test } from "bun:test";

import {
  FollowUpSuggestionModeSchema,
  FollowUpSuggestionsPartDataSchema,
  MastraClientConfigSchema,
  followUpSuggestionMode,
  followUpSuggestionSources,
} from "../src/wire.ts";

describe("follow-up suggestion wire contracts", () => {
  test("defaults disabled with a three-question limit", () => {
    const config = MastraClientConfigSchema.parse({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
    });

    expect(config.followUpSources).toEqual({ genie: false, generated: false });
    expect(followUpSuggestionMode(config.followUpSources)).toBe("none");
    expect(config.followUpSuggestionLimit).toBe(3);
  });

  test("publishes every mode as flags that round-trip", () => {
    for (const mode of FollowUpSuggestionModeSchema.options) {
      expect(followUpSuggestionMode(followUpSuggestionSources(mode))).toBe(mode);
    }
  });

  test("publishes no mode string that AppKit could redact", () => {
    const config = MastraClientConfigSchema.parse({
      basePath: "/api/mastra",
      defaultAgent: "support",
      agents: ["support"],
      followUpSources: followUpSuggestionSources("auto"),
    });
    expect(Object.values(config.followUpSources).every((flag) => typeof flag === "boolean")).toBe(
      true,
    );
  });

  test("accepts only the published source policies", () => {
    expect(FollowUpSuggestionModeSchema.options).toEqual(["none", "genie", "generated", "auto"]);
  });

  test("validates persisted source data up to ten questions", () => {
    const questions = Array.from({ length: 10 }, (_, index) => `Question ${index + 1}?`);
    expect(FollowUpSuggestionsPartDataSchema.parse({ questions, source: "model" })).toEqual({
      questions,
      source: "model",
    });
    expect(() =>
      FollowUpSuggestionsPartDataSchema.parse({
        questions: [...questions, "Question 11?"],
        source: "genie",
      }),
    ).toThrow();
  });
});
