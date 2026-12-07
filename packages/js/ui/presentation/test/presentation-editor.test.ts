import { describe, expect, it } from "bun:test";
import { PresentationDocumentSchema } from "@dbx-tools/shared-presentation";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PresentationEditor } from "../src/presentation-editor.tsx";

const document = PresentationDocumentSchema.parse({
  deck: {
    schemaVersion: 1,
    id: "demo",
    title: "Demo",
    theme: "simple",
    sections: [{ id: "main", name: "Main", slideIds: ["one", "two"] }],
    assets: {},
    revision: 0,
    createdAt: "2026-12-07T00:00:00.000Z",
    updatedAt: "2026-12-07T00:00:00.000Z",
  },
  slides: {
    one: { schemaVersion: 1, id: "one", kind: "content", layout: { type: "stack" }, slots: {} },
    two: {
      schemaVersion: 1,
      id: "two",
      kind: "content",
      layout: { type: "stack" },
      slots: {},
      notes: "Talk track",
    },
  },
});

describe("presentation editor shell", () => {
  it("exposes filmstrip, native editing controls, notes, preview, history, and expansion", () => {
    const html = renderToStaticMarkup(
      createElement(PresentationEditor, {
        document,
        activeSlideId: "one",
        onActiveSlideChange() {},
        onDispatch() {},
        stage: createElement("div", null, "Native stage"),
      }),
    );
    for (const label of [
      "Slides",
      "Add slide",
      "Align",
      "Distribute",
      "Undo",
      "Redo",
      "Notes",
      "Preview",
      "Expand editor",
    ]) {
      expect(html).toContain(label);
    }
    expect(html).toContain("Native stage");
    expect(html).not.toMatch(/studio|room|account/i);
  });
});
