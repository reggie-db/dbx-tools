import { describe, expect, it } from "bun:test";
import type { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";
import { MCPAppHost } from "../src/support/mcp-app-host.ts";

function fixture() {
  const handlers: Record<string, unknown> = {};
  const capabilities: unknown[] = [];
  let closed = 0;
  const bridge = {
    set oncalltool(value: unknown) {
      handlers.callTool = value;
    },
    set onlistresources(value: unknown) {
      handlers.listResources = value;
    },
    set onreadresource(value: unknown) {
      handlers.readResource = value;
    },
    set onrequestdisplaymode(value: unknown) {
      handlers.displayMode = value;
    },
    addEventListener(name: string, value: unknown) {
      handlers[name] = value;
    },
    async connect() {},
    async teardownResource() {
      handlers.tornDown = true;
      return {};
    },
  } as unknown as AppBridge;
  const transport = {
    async close() {
      closed += 1;
    },
  } as unknown as PostMessageTransport;
  const frame = {} as Window;
  const host = new MCPAppHost({
    frameWindow: frame,
    allowedTools: new Set(["presentation_open"]),
    allowedResources: new Set(["ui://presentation/editor"]),
    csp: { connectDomains: ["https://example.com"] },
    callTool: async () => ({ content: [] }),
    listResources: async () => ({
      resources: [
        { uri: "ui://presentation/editor", name: "Presentation" },
        { uri: "ui://unapproved", name: "Unapproved" },
      ],
    }),
    readResource: async ({ uri }) => ({
      contents: [{ uri, text: "<html></html>" }],
    }),
    bridgeFactory: (value) => {
      capabilities.push(value);
      return bridge;
    },
    transportFactory: (target, source) => {
      expect(target).toBe(frame);
      expect(source).toBe(frame);
      return transport;
    },
  });
  return { host, handlers, capabilities, closed: () => closed };
}

describe("MCP App host", () => {
  it("allows only approved tools and resources with sandbox capabilities", async () => {
    const { host, handlers, capabilities } = fixture();
    const callTool = handlers.callTool as (params: { name: string }, extra: {}) => Promise<unknown>;
    await expect(callTool({ name: "presentation_open" }, {})).resolves.toEqual({ content: [] });
    await expect(callTool({ name: "admin_delete" }, {})).rejects.toThrow("not allowed");
    const listResources = handlers.listResources as (
      params: {},
      extra: {},
    ) => Promise<{ resources: { uri: string; name?: string }[] }>;
    expect((await listResources({}, {})).resources).toEqual([
      { uri: "ui://presentation/editor", name: "Presentation" },
    ]);
    expect(capabilities[0]).toMatchObject({
      serverTools: {},
      serverResources: {},
      sandbox: { permissions: {}, csp: { connectDomains: ["https://example.com"] } },
    });
    expect(capabilities[0]).not.toHaveProperty("openLinks");
    expect(capabilities[0]).not.toHaveProperty("downloadFile");
    await host.dispose();
  });

  it("surfaces resource failures and rejects stale frames after teardown", async () => {
    const { host, handlers, closed } = fixture();
    const readResource = handlers.readResource as (
      params: { uri: string },
      extra: {},
    ) => Promise<unknown>;
    await expect(readResource({ uri: "ui://unapproved" }, {})).rejects.toThrow("not allowed");
    await host.dispose();
    expect(closed()).toBe(1);
    await expect(readResource({ uri: "ui://presentation/editor" }, {})).rejects.toThrow("disposed");
  });
});
