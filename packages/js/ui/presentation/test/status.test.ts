import { describe, expect, it } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PresentationEditorStatus } from "../src/status.tsx";

describe("presentation editor status", () => {
  it("shows an actionable conflict without losing unsaved work", () => {
    const html = renderToStaticMarkup(
      createElement(PresentationEditorStatus, {
        conflictRevision: 4,
        pendingCount: 2,
        onReviewLatest() {},
        onDiscardLocal() {},
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain("2 unsaved changes are still here");
    expect(html).toContain("Review latest");
    expect(html).toContain("Discard local changes");
    expect(html).not.toContain("spinner");
  });

  it("shows the actual save error and a retry action", () => {
    const html = renderToStaticMarkup(
      createElement(PresentationEditorStatus, {
        error: new Error("The authorized filesystem is unavailable."),
        onRetry() {},
      }),
    );
    expect(html).toContain("Could not save changes");
    expect(html).toContain("The authorized filesystem is unavailable.");
    expect(html).toContain("Retry save");
  });

  it("renders nothing during ordinary editing", () => {
    expect(renderToStaticMarkup(createElement(PresentationEditorStatus))).toBe("");
  });
});
