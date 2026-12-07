import { describe, expect, it } from "bun:test";
import { PRESENTATION_GUEST_HTML } from "../src/guest.ts";

describe("presentation MCP guest", () => {
  it("is self-contained and routes refresh through the allowed presentation operation", () => {
    expect(PRESENTATION_GUEST_HTML).toContain("<!doctype html>");
    expect(PRESENTATION_GUEST_HTML).toContain("presentation_open");
    expect(PRESENTATION_GUEST_HTML).not.toMatch(/<script[^>]+src=/i);
    expect(PRESENTATION_GUEST_HTML).not.toContain("node_modules");
    expect(PRESENTATION_GUEST_HTML).not.toMatch(/\bimport\s+[^;]+from\b/);
  });
});
