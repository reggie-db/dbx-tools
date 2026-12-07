import { describe, expect, it } from "bun:test";
import {
  PresentationDocumentSchema,
  PresentationArtifactManifestSchema,
  PresentationCreateSchema,
  PresentationInspectSchema,
  PresentationMutationPreviewSchema,
  PresentationMutationResultSchema,
  PresentationMutationSchema,
  PresentationReferenceSchema,
  PresentationScopeSchema,
} from "../src/contracts.ts";

const deck = {
  schemaVersion: 1,
  id: "sample",
  title: "Sample",
  theme: "simple",
  sections: [],
  assets: {},
  revision: 0,
  createdAt: "2026-12-07T00:00:00.000Z",
  updatedAt: "2026-12-07T00:00:00.000Z",
};

describe("presentation wire boundary", () => {
  it("parses a native document and rejects unknown deck fields", () => {
    expect(PresentationDocumentSchema.parse({ deck, slides: {} }).deck.id).toBe("sample");
    expect(
      PresentationDocumentSchema.safeParse({ deck: { ...deck, legacy: true }, slides: {} }).success,
    ).toBe(false);
  });

  it("accepts native mutations but rejects unknown operation fields", () => {
    const request = {
      presentation: { id: "sample", revision: 0 },
      requestId: "d7dc361a-927c-4992-9afe-492303b84bcc",
      mutations: [{ op: "deck.set", path: "/title", value: "Updated" }],
    };
    expect(PresentationMutationSchema.parse(request).mutations).toHaveLength(1);
    expect(
      PresentationMutationSchema.safeParse({
        ...request,
        mutations: [{ ...request.mutations[0], unexpected: true }],
      }).success,
    ).toBe(false);
    expect(PresentationMutationSchema.safeParse({ ...request, requestId: "tab-1" }).success).toBe(
      false,
    );
    expect(
      PresentationMutationSchema.safeParse({
        ...request,
        mutations: [{ op: "deck.set", path: "/html", value: { markup: "<p>Hi</p>" } }],
      }).success,
    ).toBe(false);
  });

  it("rejects malformed references and empty authorization scopes", () => {
    expect(PresentationReferenceSchema.safeParse({ id: "sample", revision: -1 }).success).toBe(
      false,
    );
    expect(PresentationReferenceSchema.safeParse({ id: "../sample", revision: 0 }).success).toBe(
      false,
    );
    expect(PresentationScopeSchema.safeParse("").success).toBe(false);
  });

  it("rejects active content at the native document boundary", () => {
    const unsafe = PresentationDocumentSchema.safeParse({
      deck: { ...deck, html: { markup: "<script>alert(1)</script>" } },
      slides: {},
    });
    expect(unsafe.success).toBe(false);
    if (!unsafe.success) expect(unsafe.error.issues[0]?.path).toEqual(["deck", "html"]);
  });

  it("parses create, inspect, and preview at their separate wire boundaries", () => {
    const requestId = "d7dc361a-927c-4992-9afe-492303b84bcc";
    expect(
      PresentationCreateSchema.parse({ requestId, document: { deck, slides: {} } }).document.deck
        .revision,
    ).toBe(0);
    expect(
      PresentationCreateSchema.safeParse({
        requestId,
        document: { deck, slides: {} },
        scope: "alice",
      }).success,
    ).toBe(false);
    expect(PresentationInspectSchema.parse({ id: "sample" })).toEqual({ id: "sample" });
    expect(PresentationInspectSchema.safeParse({ id: "sample", path: "/tmp/deck" }).success).toBe(
      false,
    );
    expect(
      PresentationMutationPreviewSchema.parse({
        base: { id: "sample", revision: 0 },
        affectedSlideIds: [],
        affectedObjectIds: [],
        findings: [],
      }).findings,
    ).toEqual([]);
    expect(
      PresentationMutationResultSchema.safeParse({
        status: "conflict",
        presentation: { id: "sample", revision: 1 },
        path: "/tmp/deck",
      }).success,
    ).toBe(false);
  });

  it("requires complete artifact metadata without filesystem paths or unknown fields", () => {
    const artifact = {
      id: "d7dc361a-927c-4992-9afe-492303b84bcc",
      presentation: { id: "sample", revision: 1 },
      format: "pptx" as const,
      filename: "sample.pptx",
      mediaType: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      size: 42,
      sha256: "a".repeat(64),
      findings: [],
    };
    expect(PresentationArtifactManifestSchema.parse(artifact)).toEqual(artifact);
    const { findings: _findings, ...withoutFindings } = artifact;
    expect(PresentationArtifactManifestSchema.parse(withoutFindings).findings).toEqual([]);
    expect(
      PresentationArtifactManifestSchema.safeParse({ ...artifact, path: "/tmp/secret" }).success,
    ).toBe(false);
    expect(
      PresentationArtifactManifestSchema.safeParse({ ...artifact, filename: "../secret" }).success,
    ).toBe(false);
    expect(PresentationArtifactManifestSchema.safeParse({ ...artifact, size: 0 }).success).toBe(
      false,
    );
  });
});
