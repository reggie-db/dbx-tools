import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { brand } from "./fixtures.ts";
import { editBrandHistory, updateBrandHistory } from "../src/brand-history.ts";
import { normalizeBrandGenerationRequest } from "../src/schema.ts";

describe("brand generation input and history", () => {
  it("retains build events and updates the selected brand without adding another entry", () => {
    const entries = updateBrandHistory([], { name: "Original" }, brand, 10);
    const original = entries[0]!;
    const events = [
      { type: "progress", stage: "search", status: "complete", message: "Read official sources" },
    ] as const;
    const updated = updateBrandHistory(
      entries,
      { name: "Updated", prompt: "Use current artwork", historyId: original.id },
      brand,
      10,
      undefined,
      events,
    );
    assert.equal(updated.length, 1);
    assert.equal(updated[0]?.id, original.id);
    assert.deepEqual(updated[0]?.events, events);
    const edited = editBrandHistory(updated, {
      id: original.id,
      brand: { ...brand.brand, name: "Edited" },
    });
    assert.deepEqual(edited?.[0]?.events, events);
  });

  it("stores and edits extended brand evidence without losing it", () => {
    const extended = {
      ...brand,
      brand: {
        ...brand.brand,
        assets: {
          ...brand.brand.assets,
          icon: {
            light: "https://example.com/icon.svg",
            onPrimary: "backed" as const,
            availability: {
              light: { status: "verified" as const, source: "https://example.com/icon.svg" },
              dark: { status: "absent" as const },
            },
          },
        },
        typography: {
          ...brand.brand.typography,
          faces: [
            {
              family: "DM Sans",
              url: "https://example.com/fonts/dm-sans.woff2",
              format: "woff2" as const,
              weight: 400,
              style: "normal" as const,
              sha256: "d".repeat(64),
              embedding: { permission: "unknown" as const },
            },
          ],
        },
      },
    };
    const [stored] = updateBrandHistory([], { name: "Extended" }, extended, 10);
    assert.deepEqual(JSON.parse(JSON.stringify(stored!.package.brand)), extended.brand);
    const [edited] = editBrandHistory([stored!], {
      id: stored!.id,
      brand: { ...stored!.package.brand, name: "Edited" },
    })!;
    assert.deepEqual(edited!.package.brand.assets.icon, extended.brand.assets.icon);
    assert.deepEqual(edited!.package.brand.typography.faces, extended.brand.typography.faces);
  });

  it("cannot create an update target outside the user's saved history", () => {
    assert.throws(
      () => updateBrandHistory([], { name: "Other", historyId: "unowned" }, brand, 10),
      /Saved brand not found/,
    );
  });
  it("edits one saved brand without duplicating entries or losing research provenance", () => {
    const entries = updateBrandHistory(
      [],
      { name: "Original" },
      { ...brand, sources: [{ url: "https://example.com/research", fetched: true }] },
      10,
      new Date("2026-01-01T00:00:00Z"),
    );
    const original = entries[0]!;
    const edited = editBrandHistory(entries, {
      id: original.id,
      brand: { ...original.package.brand, name: "Edited brand" },
    });
    assert.equal(edited?.length, 1);
    assert.equal(edited?.[0]?.id, original.id);
    assert.equal(edited?.[0]?.generatedAt, original.generatedAt);
    assert.deepEqual(edited?.[0]?.request, original.request);
    assert.deepEqual(edited?.[0]?.package.sources, original.package.sources);
    assert.deepEqual(edited?.[0]?.package.visualReferences, original.package.visualReferences);
    assert.equal(edited?.[0]?.package.brand.name, "Edited brand");
    assert.equal(original.package.brand.name, brand.brand.name);
  });

  it("does not create entries for IDs outside the current user's saved history", () => {
    assert.equal(editBrandHistory([], { id: "missing", brand: brand.brand }), undefined);
  });

  it("extracts a normalized HTTPS website from free-form brand information", () => {
    assert.deepEqual(
      normalizeBrandGenerationRequest({
        prompt: "Databricks\ndatabricks.com",
      }),
      {
        prompt: "Databricks\ndatabricks.com",
        website: "https://databricks.com/",
      },
    );
  });

  it("preserves free-form information when no website is present", () => {
    assert.deepEqual(
      normalizeBrandGenerationRequest({
        prompt: "A regional restaurant brand with a warm family voice",
      }),
      {
        prompt: "A regional restaurant brand with a warm family voice",
      },
    );
  });

  it("keeps generated brands newest-first, deduplicated, and bounded", () => {
    const firstRequest = { prompt: "First\nfirst.example" };
    const secondRequest = { prompt: "Second\nsecond.example" };
    const first = updateBrandHistory([], firstRequest, brand, 2, new Date("2026-01-01T00:00:00Z"));
    const second = updateBrandHistory(
      first,
      secondRequest,
      brand,
      2,
      new Date("2026-01-02T00:00:00Z"),
    );
    const refreshed = updateBrandHistory(
      second,
      firstRequest,
      brand,
      2,
      new Date("2026-01-03T00:00:00Z"),
    );

    assert.deepEqual(
      refreshed.map(({ request, generatedAt }) => ({ request, generatedAt })),
      [
        { request: firstRequest, generatedAt: "2026-01-03T00:00:00.000Z" },
        { request: secondRequest, generatedAt: "2026-01-02T00:00:00.000Z" },
      ],
    );
  });
});
