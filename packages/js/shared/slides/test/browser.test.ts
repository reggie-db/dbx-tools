import { describe, expect, it } from "bun:test";
import {
  SlidesClientConfigSchema,
  SlidesDecksSchema,
  slidesDeckListUrl,
  slidesFrameUrl,
  slidesMcpTargetUrl,
  slidesMcpUrl,
  slidesServiceDeckListUrl,
  slidesServiceMcpUrl,
  slidesServiceHealthUrl,
} from "../src/browser.ts";

describe("slides browser boundary", () => {
  it("accepts the native deck-list subset and removes unrelated host fields", () => {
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
          owner: "local:reggie.pierce",
          role: "owner",
        },
      ]),
    ).toEqual([
      {
        id: "company-brief",
        title: "Company brief",
      },
    ]);
  });

  it("publishes only serializable iframe configuration", () => {
    expect(
      SlidesClientConfigSchema.parse({
        serviceUrl: "http://127.0.0.1:4321/?user=reggie.pierce",
        basePath: "/api/slides",
        defaultDeckId: "company-brief",
      }),
    ).toEqual({
      serviceUrl: "http://127.0.0.1:4321/?user=reggie.pierce",
      basePath: "/api/slides",
      defaultDeckId: "company-brief",
    });
  });

  it("builds thin local proxies and native service URLs", () => {
    expect(slidesDeckListUrl()).toBe("/api/slides/decks");
    expect(slidesMcpUrl()).toBe("/api/slides/mcp");
    expect(slidesServiceHealthUrl("http://127.0.0.1:4321/api/slides/host/").pathname).toBe(
      "/api/slides/host/health",
    );
    expect(
      slidesServiceDeckListUrl(
        "http://127.0.0.1:4321/?user=reggie.pierce",
        "company-brief",
      ).toString(),
    ).toBe("http://127.0.0.1:4321/api/actions/deck.list?user=reggie.pierce&deck=company-brief");
    expect(
      slidesServiceMcpUrl("http://127.0.0.1:4321/?user=reggie.pierce", "company-brief").toString(),
    ).toBe("http://127.0.0.1:4321/mcp?user=reggie.pierce&deck=company-brief");
    expect(
      slidesMcpTargetUrl(
        "http://127.0.0.1:4321/mcp?user=reggie.pierce",
        "/api/slides/mcp?deck=company-brief&cursor=next",
      ).toString(),
    ).toBe("http://127.0.0.1:4321/mcp?user=reggie.pierce&deck=company-brief&cursor=next");
  });

  it("uses the native editor on desktop and viewer on mobile", () => {
    expect(slidesFrameUrl("/api/slides/host/", "company-brief", "editor")).toBe(
      "/api/slides/host/editor?deck=company-brief&slide=1",
    );
    expect(slidesServiceDeckListUrl("http://127.0.0.1:4321/api/slides/host/").pathname).toBe(
      "/api/slides/host/api/actions/deck.list",
    );
    expect(
      slidesFrameUrl("http://127.0.0.1:4321/?user=reggie.pierce", "company-brief", "editor"),
    ).toBe("http://127.0.0.1:4321/editor?user=reggie.pierce&deck=company-brief&slide=1");
    expect(
      slidesFrameUrl("http://127.0.0.1:4321/?user=reggie.pierce", "company-brief", "viewer"),
    ).toBe("http://127.0.0.1:4321/?user=reggie.pierce&deck=company-brief&slide=1#1");
  });
});
