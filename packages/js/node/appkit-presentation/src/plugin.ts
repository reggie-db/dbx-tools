/** Thin AppKit boundary for an external presentation service. */
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  defineManifest,
  Plugin,
  toPlugin,
  type BasePluginConfig,
  type IAppRouter,
} from "@databricks/appkit";
import {
  PRESENTATION_BASE_PATH,
  PRESENTATION_PLUGIN_NAME,
  PRESENTATION_ROUTES,
  PresentationClientConfigSchema,
  presentationMcpTargetUrl,
  presentationServiceDeckListUrl,
  presentationServiceMcpUrl,
} from "@dbx-tools/shared-presentation";
import ProxyModule from "http-proxy-3";

/** Host configuration for the external presentation application. */
export interface PresentationPluginConfig extends BasePluginConfig {
  /** Root URL of the external presentation host, optionally including local identity query data. */
  readonly serviceUrl?: URL;
  /** Presentation selected when the browser route does not specify one. */
  readonly defaultPresentationId?: string;
  /** Native MCP endpoint. Defaults to `/mcp` on `serviceUrl`; false disables the passthrough. */
  readonly mcpUrl?: URL | false;
}

/** Publish iframe configuration and forward native HTTP and MCP traffic without rebuilding it. */
export class PresentationPlugin extends Plugin<PresentationPluginConfig> {
  static manifest = defineManifest<"presentation">({
    name: PRESENTATION_PLUGIN_NAME,
    displayName: "Presentations",
    description: "Iframe and protocol passthrough for an external presentation host.",
    stability: "beta",
    resources: { required: [], optional: [] },
  });

  private readonly proxy = ProxyModule.createProxyServer({
    changeOrigin: true,
  });
  private readonly serviceUrl: URL;

  constructor(config: PresentationPluginConfig = {}) {
    super(config);
    if (!config.serviceUrl) throw new TypeError("presentation requires serviceUrl");
    this.serviceUrl = config.serviceUrl;
  }

  override clientConfig() {
    return PresentationClientConfigSchema.parse({
      serviceUrl: this.serviceUrl.toString(),
      basePath: PRESENTATION_BASE_PATH,
      defaultPresentationId: this.config.defaultPresentationId,
    });
  }

  override injectRoutes(router: IAppRouter): void {
    this.route(router, {
      name: "presentation-decks",
      method: "post",
      path: PRESENTATION_ROUTES.decks,
      skipBodyParsing: true,
      handler: (request, response) =>
        this.forward(
          request,
          response,
          presentationServiceDeckListUrl(this.serviceUrl, this.config.defaultPresentationId),
          { origin: this.serviceUrl.origin },
        ),
    });

    if (this.config.mcpUrl === false) return;
    const target =
      this.config.mcpUrl ??
      presentationServiceMcpUrl(this.serviceUrl, this.config.defaultPresentationId);
    for (const method of ["get", "post", "delete"] as const) {
      this.route(router, {
        name: `presentation-mcp-${method}`,
        method,
        path: PRESENTATION_ROUTES.mcp,
        skipBodyParsing: true,
        handler: (request, response) =>
          this.forward(request, response, presentationMcpTargetUrl(target, request.url)),
      });
    }
  }

  /** AppKit owns lifecycle; the proxy has no listener of its own. */
  async shutdown(): Promise<void> {
    await new Promise<void>((resolve) => this.proxy.close(() => resolve()));
  }

  private forward(
    request: IncomingMessage,
    response: ServerResponse,
    target: URL,
    headers?: Record<string, string>,
  ): Promise<void> {
    return new Promise<void>((resolve) => {
      let settled = false;
      const finish = (): void => {
        if (settled) return;
        settled = true;
        response.off("finish", finish);
        response.off("close", finish);
        resolve();
      };
      response.once("finish", finish);
      response.once("close", finish);
      this.proxy.web(
        request,
        response,
        {
          target,
          ignorePath: true,
          changeOrigin: true,
          ...(headers ? { headers } : {}),
        },
        () => {
          if (!response.headersSent) {
            response.statusCode = 502;
            response.setHeader("content-type", "text/plain; charset=utf-8");
          }
          if (!response.writableEnded) response.end("Presentation service unavailable.");
          finish();
        },
      );
    });
  }
}

/** Register the external presentation boundary with native AppKit composition. */
export const presentation = toPlugin(PresentationPlugin);
