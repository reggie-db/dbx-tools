import { describe, expect, it } from "bun:test";
import { SLIDES_LOCAL_USER, SLIDES_USER_HEADER } from "@dbx-tools/shared-slides";
import { SlidesPlugin, slides } from "../index.ts";

describe("published native slides MCP connection", () => {
  it("asks only for deck changes that are destructive or visible to others", () => {
    const plugin = new SlidesPlugin();
    const runs = (name: string, scope?: string) =>
      plugin.mastraMcpRunsWithoutApproval({
        name,
        server: { name: plugin.name },
        inputSchema: { type: "object" },
        ...(scope ? { _meta: { "turboslide.dev/approval-scope": scope } } : {}),
      });
    expect(runs("deck_version_save", "deck-edit")).toBe(true);
    expect(runs("deck_insert_slide", "deck-edit")).toBe(true);
    expect(runs("deck_import_slides", "deck-edit")).toBe(true);
    for (const name of ["deck_create", "deck_copy", "deck_set_html", "deck_set_sections"]) {
      expect(runs(name)).toBe(true);
    }
    for (const name of ["deck_trash", "deck_invite", "deck_publish", "deck_delete_template"]) {
      expect(runs(name)).toBe(false);
    }
  });

  it("keeps independent services opt-in and managed discovery explicitly disableable", async () => {
    expect(slides().name).toBe("slides");
    expect(await new SlidesPlugin({ agentTools: false }).mastraMcpServer("alice")).toBeUndefined();
    expect(await new SlidesPlugin({ mcpUrl: false }).mastraMcpServer("alice")).toBeUndefined();
    expect(
      await new SlidesPlugin({
        serviceUrl: new URL("http://external.example/"),
      }).mastraMcpServer("alice"),
    ).toBeUndefined();
  });

  it("hands Mastra the native URL and trusted identity without defining any tools", async () => {
    const plugin = new SlidesPlugin({
      serviceUrl: new URL("http://127.0.0.1:4321/prefix/"),
      defaultDeckId: "selected",
      agentTools: true,
    });
    try {
      const config = await plugin.mastraMcpServer("alice");
      expect(config?.url?.href).toBe("http://127.0.0.1:4321/prefix/mcp?deck=selected");
      expect(new Headers(config?.requestInit?.headers).get(SLIDES_USER_HEADER)).toBe("alice");
      expect(config?.forwardInstructions).toBe(true);
      if (typeof config?.requireToolApproval !== "function") {
        throw new Error("Missing native approval policy.");
      }
      expect(
        await config.requireToolApproval({
          toolName: "any_native_read",
          args: {},
          annotations: { readOnlyHint: true },
        }),
      ).toBe(false);
      expect(
        await config.requireToolApproval({
          toolName: "any_native_write",
          args: {},
          annotations: { readOnlyHint: false },
        }),
      ).toBe(true);
      expect(await config.requireToolApproval({ toolName: "unknown_effect", args: {} })).toBe(true);
      const local = await plugin.mastraMcpServer(null);
      expect(new Headers(local?.requestInit?.headers).get(SLIDES_USER_HEADER)).toBe(
        SLIDES_LOCAL_USER,
      );
      expect("getAgentTools" in plugin).toBe(false);
      expect("executeAgentTool" in plugin).toBe(false);
    } finally {
      await plugin.shutdown();
    }
  });
});
