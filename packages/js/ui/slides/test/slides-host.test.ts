import { describe, expect, it } from "bun:test";
import { slidesFrameMode } from "../src/slides-host.tsx";

describe("slides iframe mode", () => {
  it("uses the editor on wider screens", () => {
    expect(slidesFrameMode(false)).toBe("editor");
  });

  it("uses only the viewer on mobile", () => {
    expect(slidesFrameMode(true)).toBe("viewer");
  });
});
