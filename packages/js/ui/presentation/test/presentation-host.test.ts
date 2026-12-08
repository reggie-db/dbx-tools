import { describe, expect, it } from "bun:test";
import { presentationFrameMode } from "../src/presentation-host.tsx";

describe("presentation iframe mode", () => {
  it("uses the editor on wider screens", () => {
    expect(presentationFrameMode(false)).toBe("editor");
  });

  it("uses only the viewer on mobile", () => {
    expect(presentationFrameMode(true)).toBe("viewer");
  });
});
