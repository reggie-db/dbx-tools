import { afterEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createServer } from "node:http";
import { SlidesPlugin, slides } from "../index.ts";

const servers: ReturnType<typeof createServer>[] = [];
afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map((server) => new Promise<void>((resolve) => server.close(() => resolve()))),
  );
});

async function fixture() {
  const calls: Array<{ method?: string; url?: string; user?: string; body: unknown }> = [];
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    calls.push({
      method: req.method,
      url: req.url,
      user: req.headers["x-turboslide-user"] as string,
      body: body ? JSON.parse(body) : undefined,
    });
    res.setHeader("content-type", "application/json");
    if (req.url?.includes("deck.failure")) {
      res.statusCode = 500;
      res.end("secret provider error");
      return;
    }
    if (req.url?.includes("/api/document")) {
      res.end(JSON.stringify({ deck: { id: "dbx-tools", revision: 2 }, slides: {} }));
    } else if (req.method === "GET") {
      res.end(
        JSON.stringify({
          implemented: !req.url?.includes("deck.missing"),
          mutates: req.url?.includes("slide.skip"),
          input: { type: "object" },
        }),
      );
    } else {
      res.end(
        JSON.stringify(
          req.url?.includes("deck.list")
            ? [{ id: "dbx-tools", title: "dbx.tools" }]
            : { revision: 2 },
        ),
      );
    }
  });
  servers.push(server);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing test port");
  return { calls, url: new URL(`http://127.0.0.1:${address.port}/prefix/`) };
}

const context = { applicationUserId: "alice" };

describe("published slides agent provider", () => {
  it("offers lazy automatically inheritable tools by default, with explicit opt-out", () => {
    expect(slides().name).toBe("slides");
    const plugin = new SlidesPlugin();
    expect(plugin.getAgentTools().map((tool) => tool.name)).toEqual([
      "list_decks",
      "read_deck",
      "action_contract",
      "read_action",
      "write_action",
    ]);
    expect(Object.values(plugin.toolkit()).every((entry) => entry.autoInheritable)).toBe(true);
    expect(new SlidesPlugin({ agentTools: false }).getAgentTools()).toEqual([]);
    expect(
      new SlidesPlugin({ serviceUrl: new URL("http://external.example/") }).getAgentTools(),
    ).toEqual([]);
  });

  it("lists and edits the same caller's decks, checking the native contract before dispatch", async () => {
    const { calls, url } = await fixture();
    const plugin = new SlidesPlugin({ serviceUrl: url, agentTools: true });
    expect(await plugin.executeAgentTool("list_decks", {}, undefined, context)).toEqual([
      { id: "dbx-tools", title: "dbx.tools" },
    ]);
    expect(
      await plugin.executeAgentTool("read_deck", { deckId: "selected" }, undefined, context),
    ).toEqual({ deck: { id: "dbx-tools", revision: 2 }, slides: {} });
    await plugin.executeAgentTool(
      "read_action",
      { action: "deck.info", deckId: "selected", input: {} },
      undefined,
      context,
    );
    await plugin.executeAgentTool(
      "write_action",
      {
        action: "slide.skip",
        deckId: "selected",
        input: { baseRevision: 1, slideIds: ["intro"], skip: true },
      },
      undefined,
      context,
    );
    expect(calls.map((call) => call.method)).toEqual(["POST", "GET", "GET", "POST", "GET", "POST"]);
    expect(calls.every((call) => call.user === "alice")).toBe(true);
    expect(calls[4]?.url).toBe("/prefix/api/actions/slide.skip?deck=selected");
    expect(calls[5]?.body).toEqual({ baseRevision: 1, slideIds: ["intro"], skip: true });
    expect(
      plugin.getAgentTools().find((tool) => tool.name === "write_action")?.annotations?.effect,
    ).toBe("destructive");
    await plugin.shutdown();
  });

  it("refuses mutations through read tools, missing identity, selectors and unavailable actions", async () => {
    const { calls, url } = await fixture();
    const plugin = new SlidesPlugin({ serviceUrl: url, agentTools: true });
    await expect(
      plugin.executeAgentTool(
        "read_action",
        { action: "slide.skip", input: {} },
        undefined,
        context,
      ),
    ).rejects.toThrow("require write_action");
    expect(calls.map((call) => call.method)).toEqual(["GET"]);
    await expect(plugin.executeAgentTool("list_decks", {})).rejects.toThrow("request identity");
    await expect(
      plugin.executeAgentTool(
        "read_action",
        { action: "https://evil.example/", input: {} },
        undefined,
        context,
      ),
    ).rejects.toThrow();
    await expect(
      plugin.executeAgentTool("list_decks", { user: "bob" }, undefined, context),
    ).rejects.toThrow();
    await expect(
      plugin.executeAgentTool(
        "read_action",
        { action: "deck.missing", input: {} },
        undefined,
        context,
      ),
    ).rejects.toThrow("not implemented");
    await expect(
      plugin.executeAgentTool("action_contract", { action: "deck.failure" }, undefined, context),
    ).rejects.toThrow("failed (500)");
    await plugin.shutdown();
  });
});
