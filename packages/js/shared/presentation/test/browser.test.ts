import { describe, expect, it } from "bun:test";
import {
  PresentationClientConfigSchema,
  PresentationDecksSchema,
  presentationDeckListUrl,
  presentationFrameUrl,
  presentationMcpTargetUrl,
  presentationMcpUrl,
  presentationServiceDeckListUrl,
  presentationServiceMcpUrl,
} from "../src/browser.ts";

describe("presentation browser boundary", () => {
  it("accepts the native deck-list subset and removes unrelated host fields", () => {
    expect(
      PresentationDecksSchema.parse([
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
      PresentationClientConfigSchema.parse({
        serviceUrl: "http://127.0.0.1:4321/?user=reggie.pierce",
        basePath: "/api/presentation",
        defaultPresentationId: "company-brief",
      }),
    ).toEqual({
      serviceUrl: "http://127.0.0.1:4321/?user=reggie.pierce",
      basePath: "/api/presentation",
      defaultPresentationId: "company-brief",
    });
  });

  it("builds thin local proxies and native service URLs", () => {
    expect(presentationDeckListUrl()).toBe("/api/presentation/decks");
    expect(presentationMcpUrl()).toBe("/api/presentation/mcp");
    expect(
      presentationServiceDeckListUrl(
        "http://127.0.0.1:4321/?user=reggie.pierce",
        "company-brief",
      ).toString(),
    ).toBe("http://127.0.0.1:4321/api/actions/deck.list?user=reggie.pierce&deck=company-brief");
    expect(
      presentationServiceMcpUrl(
        "http://127.0.0.1:4321/?user=reggie.pierce",
        "company-brief",
      ).toString(),
    ).toBe("http://127.0.0.1:4321/mcp?user=reggie.pierce&deck=company-brief");
    expect(
      presentationMcpTargetUrl(
        "http://127.0.0.1:4321/mcp?user=reggie.pierce",
        "/api/presentation/mcp?deck=company-brief&cursor=next",
      ).toString(),
    ).toBe("http://127.0.0.1:4321/mcp?user=reggie.pierce&deck=company-brief&cursor=next");
  });

  it("uses the native editor on desktop and viewer on mobile", () => {
    expect(
      presentationFrameUrl("http://127.0.0.1:4321/?user=reggie.pierce", "company-brief", "editor"),
    ).toBe("http://127.0.0.1:4321/editor?user=reggie.pierce&deck=company-brief&slide=1");
    expect(
      presentationFrameUrl("http://127.0.0.1:4321/?user=reggie.pierce", "company-brief", "viewer"),
    ).toBe("http://127.0.0.1:4321/?user=reggie.pierce&deck=company-brief&slide=1#1");
  });
});
