import { describe, expect, it } from "bun:test";
import { findPresentationQualityIssues } from "../src/quality.ts";

const canvas = { width: 1280, height: 720 };

describe("presentation quality findings", () => {
  it("identifies uneven metric baselines and long text without hiding content", () => {
    const findings = findPresentationQualityIssues({
      slideId: "metrics",
      canvas,
      objects: [
        {
          id: "metric-1",
          kind: "text",
          frame: { x: 80, y: 180, width: 300, height: 160 },
          contentFrame: { x: 80, y: 180, width: 300, height: 240 },
          baseline: 240,
          alignmentGroup: "metric-values",
        },
        {
          id: "metric-2",
          kind: "text",
          frame: { x: 450, y: 180, width: 300, height: 160 },
          baseline: 252,
          alignmentGroup: "metric-values",
        },
      ],
    });
    expect(findings.some((finding) => finding.code === "text_fit")).toBe(true);
    expect(
      findings
        .filter((finding) => finding.code === "alignment_mismatch")
        .map((finding) => finding.objectId),
    ).toEqual(["metric-1", "metric-2"]);
  });

  it("reruns fit checks after an explicit font substitute and reports logo/footer violations", () => {
    const findings = findPresentationQualityIssues({
      slideId: "closing",
      canvas,
      objects: [
        {
          id: "closing-copy",
          kind: "text",
          frame: { x: 100, y: 120, width: 700, height: 180 },
          contentFrame: { x: 100, y: 120, width: 700, height: 220 },
          fontFamily: "Authorized Sans",
          fontAvailable: true,
          fontExportEligible: true,
        },
        {
          id: "logo",
          kind: "logo",
          frame: { x: 80, y: 610, width: 240, height: 60 },
        },
        {
          id: "footer-rule",
          kind: "footer-rule",
          frame: { x: 72, y: 646, width: 1136, height: 1 },
        },
      ],
    });
    expect(findings.some((finding) => finding.code === "text_fit")).toBe(true);
    expect(findings.some((finding) => finding.code === "logo_footer_frame")).toBe(true);
    expect(findings.some((finding) => finding.code === "font_unavailable")).toBe(false);
  });

  it("distinguishes intentional overlap from an undeclared collision", () => {
    const permitted = findPresentationQualityIssues({
      slideId: "accent",
      canvas,
      objects: [
        {
          id: "panel",
          kind: "shape",
          frame: { x: 0, y: 0, width: 500, height: 720 },
          intentionalOverlapWith: ["headline"],
        },
        {
          id: "headline",
          kind: "text",
          frame: { x: 80, y: 180, width: 340, height: 120 },
        },
      ],
    });
    expect(permitted.some((finding) => finding.code === "unintended_overlap")).toBe(false);

    const collision = findPresentationQualityIssues({
      slideId: "accent",
      canvas,
      objects: [
        { id: "first", kind: "shape", frame: { x: 100, y: 100, width: 300, height: 300 } },
        { id: "second", kind: "chart", frame: { x: 200, y: 200, width: 300, height: 300 } },
      ],
    });
    expect(collision.some((finding) => finding.code === "unintended_overlap")).toBe(true);
  });
});
