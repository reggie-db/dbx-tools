import { describe, expect, it } from "bun:test";
import { presentationAgentInstructions } from "../src/instructions.ts";

describe("presentationAgentInstructions", () => {
  it("treats common presentation terms as deck synonyms", () => {
    const instructions = presentationAgentInstructions();

    for (const synonym of ["deck", "presentation", "slides", "PowerPoint", "PowerPoints"]) {
      expect(instructions).toContain(`\`${synonym}\``);
    }
    expect(instructions).toContain("synonyms for a deck");
  });
});
