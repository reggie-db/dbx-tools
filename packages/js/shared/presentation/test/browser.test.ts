import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  PresentationClientConfigSchema,
  SavedPresentationsSchema,
  presentationFileUrl,
  presentationListUrl,
  presentationPageUrl,
} from "../src/browser.ts";

describe("saved presentation links", () => {
  it("publishes only the saved-presentation API without native proxy configuration", () => {
    const config = {
      basePath: "/api/presentation",
      defaultPresentationId: "chosen",
    };
    assert.deepEqual(PresentationClientConfigSchema.parse(config), config);
    assert.equal(
      PresentationClientConfigSchema.safeParse({
        ...config,
        nativeBasePath: "/api/presentation/native/",
      }).success,
      false,
    );
  });

  it("uses the chosen ID for both viewing and exporting", () => {
    const id = "another-saved-deck";
    assert.equal(
      presentationFileUrl(id, "html"),
      "/api/presentation/saved/another-saved-deck/html",
    );
    assert.equal(presentationFileUrl(id, "pdf"), "/api/presentation/saved/another-saved-deck/pdf");
    assert.equal(new URL(presentationPageUrl(id), "http://localhost").searchParams.get("id"), id);
  });

  it("honors the host API mount and saved revision", () => {
    assert.equal(presentationListUrl("/custom/"), "/custom/saved");
    assert.equal(
      presentationFileUrl("chosen", "html", "/custom/", 42),
      "/custom/saved/chosen/html?revision=42",
    );
  });

  it("encodes an ID as one path segment", () => {
    assert.equal(presentationFileUrl("../other", "pdf"), "/api/presentation/saved/..%2Fother/pdf");
  });

  it("projects the native catalog without accepting invalid saved references", () => {
    const native = [
      {
        id: "chosen",
        title: "The saved title",
        slides: 12,
        sections: 1,
        revision: 42,
        updatedAt: "2026-12-07T00:00:00Z",
        createdAt: "2026-12-01T00:00:00Z",
      },
    ];
    const [saved] = SavedPresentationsSchema.parse(native);
    assert.equal(saved?.title, native[0]!.title);
    assert.equal(saved?.revision, 42);
    assert.equal(saved && "sections" in saved, false);
    assert.equal(
      SavedPresentationsSchema.safeParse([{ ...native[0], id: "../outside" }]).success,
      false,
    );
  });
});
