import { describe, expect, it } from "bun:test";
import {
  SlidesClientConfigSchema,
  SlidesPresentMessageSchema,
  slidesCoverUrl,
  slidesDeckIdFromLink,
  slidesDeckLink,
  slidesFrameUrl,
  slidesMcpTargetUrl,
  slidesMcpUrl,
  slidesServiceMcpUrl,
  slidesServiceUrl,
} from "../src/browser.ts";
describe("slides browser boundary", () => {
  it("validates the host-owned presentation control", () => {
    expect(SlidesPresentMessageSchema.parse({ type: "dbx-slides:present", on: true })).toEqual({
      type: "dbx-slides:present",
      on: true,
    });
    expect(
      SlidesPresentMessageSchema.safeParse({ type: "dbx-slides:present", on: "true" }).success,
    ).toBe(false);
  });
  it("reads the deck back from its link, also behind a path proxy", () => {
    const origin = "https://app.example.com";
    const deck = (href: string) => slidesDeckIdFromLink(new URL(href, origin), origin);
    expect(deck(slidesDeckLink("q4-review"))).toBe("q4-review");
    expect(deck(`/proxy/demo${slidesDeckLink("q4-review")}`)).toBe("q4-review");
    expect(deck(`https://other.example.com${slidesDeckLink("q4-review")}`)).toBeUndefined();
    expect(deck("/slides?deck=q4-review")).toBeUndefined();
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
      fileActions: "native",
      covers: false,
    });
    expect(
      SlidesClientConfigSchema.parse({
        serviceUrl: "/api/slides/host/",
        basePath: "/api/slides",
        fileActions: "host",
      }).fileActions,
    ).toBe("host");
    expect(() =>
      SlidesClientConfigSchema.parse({
        serviceUrl: "/api/slides/host/",
        basePath: "/api/slides",
        fileActions: "both",
      }),
    ).toThrow();
  });

  it("builds thin local proxies and native service URLs", () => {
    expect(slidesMcpUrl()).toBe("/api/slides/mcp");
    expect(slidesCoverUrl("/api/slides/", "company brief")).toBe(
      "/api/slides/covers?deck=company%20brief",
    );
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
    expect(
      slidesServiceUrl("http://127.0.0.1:4321/api/slides/host/", "/api/actions").pathname,
    ).toBe("/api/slides/host/api/actions");
    expect(
      slidesFrameUrl("http://127.0.0.1:4321/?user=reggie.pierce", "company-brief", "editor"),
    ).toBe("http://127.0.0.1:4321/editor?user=reggie.pierce&deck=company-brief&slide=1");
    expect(
      slidesFrameUrl("http://127.0.0.1:4321/?user=reggie.pierce", "company-brief", "viewer"),
    ).toBe("http://127.0.0.1:4321/?user=reggie.pierce&deck=company-brief&slide=1#1");
  });
});
