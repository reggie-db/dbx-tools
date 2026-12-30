/**
 * AppKit model-gateway plugin.
 *
 * @module
 */

import {
  defineManifest,
  Plugin,
  toPlugin,
  type BasePluginConfig,
  type IAppRouter,
} from "@databricks/appkit";
import { requestAccessToken, requestUserId } from "@dbx-tools/appkit";
import { type ClientProtocol } from "@dbx-tools/shared-model";
import type express from "express";

import { ModelGateway, type ModelGatewayOptions } from "./gateway.ts";
import manifest from "./manifest.json" with { type: "json" };
import {
  modelGatewayHttpRoutes,
  sendInference,
  sendModels,
  type ModelGatewayCaller,
} from "./routes.ts";

/** AppKit configuration for the model-gateway plugin. */
export interface ModelGatewayPluginConfig extends BasePluginConfig, ModelGatewayOptions {}

/** AppKit plugin exposing dynamic model discovery and compatibility routes. */
export class ModelGatewayPlugin extends Plugin<ModelGatewayPluginConfig> {
  static manifest = defineManifest<"modelGateway">(manifest);

  private readonly gateway: ModelGateway;

  constructor(config: ModelGatewayPluginConfig = {}) {
    super(config);
    this.gateway = new ModelGateway(config);
  }

  override injectRoutes(router: IAppRouter): void {
    for (const route of modelGatewayHttpRoutes(this.gateway, appKitCaller)) {
      this.route(router, route);
    }
  }

  /** Send the active principal's model catalogue. */
  async models(request: express.Request, response: express.Response): Promise<void> {
    await sendModels(this.gateway, request, response);
  }

  /** Execute one compatibility request in the active AppKit identity scope. */
  async inference(
    protocol: ClientProtocol,
    request: express.Request,
    response: express.Response,
  ): Promise<void> {
    await sendInference(this.gateway, protocol, request, response);
  }

  /** Refresh the active principal's model catalogue. */
  async refresh(): Promise<void> {
    await this.gateway.refresh();
  }

  /** Close the gateway's owned resources during AppKit shutdown. */
  async shutdown(): Promise<void> {
    await this.gateway.close();
  }

  override exports() {
    return {
      models: this.models,
      inference: this.inference,
      refresh: this.refresh,
    };
  }
}

/**
 * Databricks Apps ingress verifies the caller and forwards the identity pair, so
 * the pair authenticates. A credential the plugin cannot verify itself is rejected.
 */
function appKitCaller(request: express.Request): ModelGatewayCaller {
  if (requestAccessToken(request) && requestUserId(request)) return "authenticated";
  return request.header("authorization") ? "rejected" : "anonymous";
}

/** AppKit plugin factory for the Databricks model gateway. */
export const modelGateway = toPlugin(ModelGatewayPlugin);
