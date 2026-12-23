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
import { type ClientProtocol } from "@dbx-tools/shared-model";
import { MODEL_GATEWAY_ROUTES } from "@dbx-tools/shared-model-gateway";
import type express from "express";

import { ModelGateway, type ModelGatewayOptions } from "./gateway.ts";
import manifest from "./manifest.json" with { type: "json" };
import { sendEvents, sendHealth, sendInference, sendModels } from "./routes.ts";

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
    this.route(router, {
      name: "health",
      method: "get",
      path: MODEL_GATEWAY_ROUTES.health,
      handler: async (_request, response) => sendHealth(response),
    });
    if (this.gateway.eventsEnabled) {
      this.route(router, {
        name: "events",
        method: "get",
        path: MODEL_GATEWAY_ROUTES.events,
        handler: async (_request, response) => sendEvents(this.gateway, response),
      });
    }
    this.route(router, {
      name: "models",
      method: "get",
      path: MODEL_GATEWAY_ROUTES.models,
      handler: (request, response) => this.models(request, response),
    });
    for (const [name, path, protocol] of [
      ["chatCompletions", MODEL_GATEWAY_ROUTES.chatCompletions, "openai-chat"],
      ["responses", MODEL_GATEWAY_ROUTES.responses, "openai-responses"],
      ["messages", MODEL_GATEWAY_ROUTES.messages, "anthropic-messages"],
      ["embeddings", MODEL_GATEWAY_ROUTES.embeddings, "openai-embeddings"],
    ] as const) {
      this.route(router, {
        name,
        method: "post",
        path,
        handler: (request, response) => this.inference(protocol, request, response),
      });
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

/** AppKit plugin factory for the Databricks model gateway. */
export const modelGateway = toPlugin(ModelGatewayPlugin);
