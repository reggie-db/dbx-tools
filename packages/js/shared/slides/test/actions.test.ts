import { describe, expect, it } from "bun:test";
import {
  SLIDES_DECK_ACTIONS,
  SLIDES_DECK_ACTION_SCHEMAS,
  SlidesActionErrorSchema,
  SlidesDecksSchema,
  slidesActionUrl,
  slidesServiceActionUrl,
} from "../src/actions.ts";

describe("slides deck actions", () => {
  it("keeps the picker's deck fields and strips unrelated host fields", () => {
    expect(
      SlidesDecksSchema.parse([
        {
          id: "company-brief",
          title: "Company brief",
          slides: 8,
          sections: 2,
          revision: 4,
          updatedAt: "2026-12-08T12:00:00.000Z",
          createdAt: "2026-12-08T10:00:00.000Z",
          trashedAt: "2026-12-09T10:00:00.000Z",
          owner: "local:reggie.pierce",
        },
      ]),
    ).toEqual([
      {
        id: "company-brief",
        title: "Company brief",
        slides: 8,
        revision: 4,
        updatedAt: "2026-12-08T12:00:00.000Z",
        trashedAt: "2026-12-09T10:00:00.000Z",
      },
    ]);
    expect(() => SlidesDecksSchema.parse([{ id: "x", title: "X" }])).toThrow();
  });

  it("allowlists only the deck actions and has a contract for each", () => {
    expect([...SLIDES_DECK_ACTIONS].sort()).toEqual(
      Object.keys(
        SLIDES_DECK_ACTION_SCHEMAS,
      ).sort() as unknown as (typeof SLIDES_DECK_ACTIONS)[number][],
    );
    expect(SLIDES_DECK_ACTIONS.every((action) => action.startsWith("deck."))).toBe(true);
    expect(SLIDES_DECK_ACTIONS as readonly string[]).not.toContain("deck.set");
  });

  it("requires the confirmation and revision that make writes safe", () => {
    const { remove, rename } = {
      remove: SLIDES_DECK_ACTION_SCHEMAS["deck.remove"].input,
      rename: SLIDES_DECK_ACTION_SCHEMAS["deck.rename"].input,
    };
    expect(remove.safeParse({ id: "a", baseRevision: 1 }).success).toBe(false);
    expect(remove.safeParse({ id: "a", baseRevision: 1, confirm: false }).success).toBe(false);
    expect(remove.safeParse({ id: "a", baseRevision: 1, confirm: true }).success).toBe(true);
    expect(rename.safeParse({ name: "New" }).success).toBe(false);
    expect(rename.safeParse({ name: "New", baseRevision: 3 }).success).toBe(true);
  });

  it("parses a stale-revision refusal", () => {
    expect(
      SlidesActionErrorSchema.parse({
        error: { name: "ConflictError", status: 409, message: "Stale", currentRevision: 7 },
      }).error.currentRevision,
    ).toBe(7);
  });

  it("builds the proxy and native action URLs", () => {
    expect(slidesActionUrl("/api/slides/", "deck.rename", "company brief")).toBe(
      "/api/slides/actions/deck.rename?deck=company%20brief",
    );
    expect(slidesActionUrl("/api/slides", "deck.list")).toBe("/api/slides/actions/deck.list");
    expect(
      slidesServiceActionUrl(
        "http://127.0.0.1:4321/?user=reggie.pierce",
        "deck.list",
        "company-brief",
      ).toString(),
    ).toBe("http://127.0.0.1:4321/api/actions/deck.list?user=reggie.pierce&deck=company-brief");
  });
});
