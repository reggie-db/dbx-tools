import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, it } from "node:test";
import { slidesSkillMounts } from "../index.ts";
import { nativeContract, nativeInput } from "./fixtures/native-contract.ts";

async function reference(name: string): Promise<string> {
  const [mount] = slidesSkillMounts();
  assert.ok(mount);
  return readFile(join(mount.root, "dbx-tools-slides", "references", name), "utf8");
}

describe("pinned dbx-slides authoring contracts", () => {
  it("uses the released owner's exact schemas instead of mirrored validators", async () => {
    assert.equal(nativeContract.source.release, "v2026.12.8-dbx.16");
    const batching = await reference("batching.md");
    for (const name of Object.keys(nativeContract.inputSchemas)) {
      assert.match(batching, new RegExp(`slides_${name}\\b`));
    }
    assert.match(batching, /"toolNames"/);
    assert.match(batching, /generator__list_brands/);
    for (const name of ["deck_list", "deck_list_templates", "deck_get_info"]) {
      assert.deepEqual(nativeInput(name).parse({}), {});
    }
    assert.deepEqual(nativeInput("deck_get_slide").parse({ slideId: "architecture" }), {
      slideId: "architecture",
    });
    assert.equal(
      nativeInput("deck_get_slide").safeParse({ slideId: "Architecture 1" }).success,
      false,
    );
    assert.equal(nativeInput("deck_get_info").safeParse({ deckId: "other" }).success, false);
    assert.equal(
      nativeInput("deck_update_slide").safeParse({
        slideId: "architecture",
        baseRevision: 3,
        mutations: [
          { op: "slide.set", slideId: "architecture", path: "/title", value: "Architecture" },
          { op: "slide.set", slideId: "architecture", path: "/notes", value: "Evidence" },
        ],
      }).success,
      true,
    );
    assert.equal(
      nativeInput("deck_update_slide").safeParse({
        slideId: "architecture",
        baseRevision: 3,
        mutations: [{}],
      }).success,
      false,
    );
  });

  it("keeps target, brand, quality and owner-resource guardrails explicit", async () => {
    const native = await reference("native-authoring.md");
    assert.match(native, /create result does not retarget/i);
    assert.match(native, /`targetDeck`/);
    assert.match(native, /every subsequent read, write, lint and validation call/);
    assert.match(native, /Do not inject `targetDeck` into older schemas/);
    assert.match(native, /Never pass undeclared `deckId`/);
    assert.match(native, /unrelated default deck/);
    assert.match(native, /Do not delete, trash, recreate, or version-restore/);
    for (const resource of ["deck://manifest", "deck://lint", "deck://slides/{id}"]) {
      assert.ok(nativeContract.resources.includes(resource), resource);
    }
    for (const name of ["turboslide-api", "turboslide-create", "turboslide-verify"]) {
      assert.match(native, new RegExp(`\\b${name}\\b`));
    }
    const branding = await reference("branding.md");
    assert.match(branding, /saved-brand lookup first/i);
    assert.match(branding, /Selection and generation are not application/);
    for (const name of [
      "generator__list_brands",
      "generator__get_brand",
      "generator__generate_brand",
      "generator__start_brand_generation",
      "generator__get_brand_generation",
      "generator__list_brand_generations",
      "generator__cancel_brand_generation",
    ]) {
      assert.match(branding, new RegExp(name));
    }
    assert.match(
      branding,
      /Do not call either generation entry point on a suitable saved-brand hit/,
    );
    const quality = await reference("quality.md");
    assert.match(quality, /delivered deck id and final revision/);
    assert.match(quality, /Programmatic checks are not visual review/);
    const recipes = await reference("editorial-recipes.md");
    assert.match(recipes, /compatible owner-provided layout/);
    assert.match(recipes, /If it is unavailable/);
    assert.match(recipes, /native editable objects/);
    for (const recipe of [
      "Cover",
      "Argument",
      "Ruled comparison",
      "Architecture",
      "Metric",
      "Timeline",
      "Closer",
    ]) {
      assert.match(recipes, new RegExp(recipe));
    }
    const provenance = await reference("provenance.md");
    assert.match(provenance, /1\.3\.0/);
    assert.match(provenance, /1\.2\.3/);
    assert.match(provenance, /not interchangeable/);
  });
});
