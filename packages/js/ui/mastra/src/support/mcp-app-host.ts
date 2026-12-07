/** Sandboxed MCP Apps host using the official bridge and postMessage transport. */
import {
  AppBridge,
  PostMessageTransport,
  type McpUiResourceCsp,
} from "@modelcontextprotocol/ext-apps/app-bridge";

type CallToolParams = Parameters<NonNullable<AppBridge["oncalltool"]>>[0];
type CallToolResult = Awaited<ReturnType<NonNullable<AppBridge["oncalltool"]>>>;
type ListResourcesParams = Parameters<NonNullable<AppBridge["onlistresources"]>>[0];
type ListResourcesResult = Awaited<ReturnType<NonNullable<AppBridge["onlistresources"]>>>;
type ReadResourceParams = Parameters<NonNullable<AppBridge["onreadresource"]>>[0];
type ReadResourceResult = Awaited<ReturnType<NonNullable<AppBridge["onreadresource"]>>>;

export interface MCPAppHostOptions {
  readonly frameWindow: Window;
  readonly allowedTools: ReadonlySet<string>;
  readonly allowedResources: ReadonlySet<string>;
  readonly csp?: McpUiResourceCsp;
  readonly maxWidth?: number;
  readonly maxHeight?: number;
  readonly callTool: (params: CallToolParams, signal?: AbortSignal) => Promise<CallToolResult>;
  readonly listResources: (
    params: ListResourcesParams,
    signal?: AbortSignal,
  ) => Promise<ListResourcesResult>;
  readonly readResource: (
    params: ReadResourceParams,
    signal?: AbortSignal,
  ) => Promise<ReadResourceResult>;
  readonly onSize?: (size: { width: number; height: number }) => void;
  readonly onDisplayMode?: (mode: "inline" | "fullscreen") => void;
  readonly bridgeFactory?: (
    capabilities: ConstructorParameters<typeof AppBridge>[2],
    options: ConstructorParameters<typeof AppBridge>[3],
  ) => AppBridge;
  readonly transportFactory?: (target: Window, source: Window) => PostMessageTransport;
}

/** One iframe bridge instance; dispose it when the frame unmounts or changes resource. */
export class MCPAppHost {
  private readonly bridge: AppBridge;
  private readonly transport: PostMessageTransport;
  private disposed = false;

  constructor(options: MCPAppHostOptions) {
    const capabilities = {
      serverTools: {},
      serverResources: {},
      logging: {},
      sandbox: {
        permissions: {},
        ...(options.csp ? { csp: options.csp } : {}),
      },
    } satisfies ConstructorParameters<typeof AppBridge>[2];
    this.bridge =
      options.bridgeFactory?.(capabilities, {
        hostContext: {
          displayMode: "inline",
          availableDisplayModes: ["inline", "fullscreen"],
          containerDimensions: {
            maxWidth: options.maxWidth ?? 700,
            maxHeight: options.maxHeight ?? 900,
          },
        },
      }) ??
      new AppBridge(null, { name: "dbx tools", version: "1" }, capabilities, {
        hostContext: {
          displayMode: "inline",
          availableDisplayModes: ["inline", "fullscreen"],
          containerDimensions: {
            maxWidth: options.maxWidth ?? 700,
            maxHeight: options.maxHeight ?? 900,
          },
        },
      });
    this.transport =
      options.transportFactory?.(options.frameWindow, options.frameWindow) ??
      new PostMessageTransport(options.frameWindow, options.frameWindow);
    this.bridge.oncalltool = async (params) => {
      this.requireLive();
      if (!options.allowedTools.has(params.name)) {
        throw new Error(`MCP App tool is not allowed: ${params.name}`);
      }
      return options.callTool(params);
    };
    this.bridge.onlistresources = async (params) => {
      this.requireLive();
      const listed = await options.listResources(params);
      return {
        ...listed,
        resources: listed.resources.filter((resource) =>
          options.allowedResources.has(resource.uri),
        ),
      };
    };
    this.bridge.onreadresource = async (params) => {
      this.requireLive();
      if (!options.allowedResources.has(params.uri)) {
        throw new Error(`MCP App resource is not allowed: ${params.uri}`);
      }
      return options.readResource(params);
    };
    this.bridge.onrequestdisplaymode = async ({ mode }) => {
      this.requireLive();
      const selected: "inline" | "fullscreen" = mode === "fullscreen" ? "fullscreen" : "inline";
      options.onDisplayMode?.(selected);
      return { mode: selected };
    };
    this.bridge.addEventListener("sizechange", ({ width, height }) => {
      if (this.disposed) return;
      options.onSize?.({
        width: Math.min(width ?? options.maxWidth ?? 700, options.maxWidth ?? 700),
        height: Math.min(height ?? options.maxHeight ?? 900, options.maxHeight ?? 900),
      });
    });
  }

  connect(): Promise<void> {
    this.requireLive();
    return this.bridge.connect(this.transport);
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    await this.bridge.teardownResource({}).catch(() => undefined);
    await this.transport.close();
  }

  private requireLive(): void {
    if (this.disposed) throw new Error("MCP App host is disposed.");
  }
}
