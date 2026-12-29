/**
 * Browser-safe model-gateway route contracts.
 *
 * @module
 */

/** Mount-relative HTTP routes exposed by model-gateway servers. */
export const MODEL_GATEWAY_ROUTES = {
  health: "/healthz",
  models: "/v1/models",
  chatCompletions: "/v1/chat/completions",
  responses: "/v1/responses",
  messages: "/v1/messages",
  embeddings: "/v1/embeddings",
  events: "/v1/events",
} as const;

/** Health path of the standalone gateway, which serves every other route from its origin. */
export const MODEL_GATEWAY_STANDALONE_HEALTH_PATH = `/api${MODEL_GATEWAY_ROUTES.health}` as const;
