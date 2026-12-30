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
  aiDecideDecision: "/v1/ai-decide/decisions/:decisionId",
  aiDecideSession: "/v1/ai-decide/sessions/:sessionId",
  aiDecideUpgrade: "/v1/ai-decide/sessions/:sessionId/upgrade",
} as const;

/** Mount-relative path of one AI Decide decision record. */
export function aiDecideDecisionPath(decisionId: string): string {
  return MODEL_GATEWAY_ROUTES.aiDecideDecision.replace(
    ":decisionId",
    encodeURIComponent(decisionId),
  );
}

/** Mount-relative path of one AI Decide routing session. */
export function aiDecideSessionPath(sessionId: string): string {
  return MODEL_GATEWAY_ROUTES.aiDecideSession.replace(":sessionId", encodeURIComponent(sessionId));
}

/** Mount-relative path that requests an upgrade for one AI Decide routing session. */
export function aiDecideUpgradePath(sessionId: string): string {
  return MODEL_GATEWAY_ROUTES.aiDecideUpgrade.replace(":sessionId", encodeURIComponent(sessionId));
}

/** Health path of the standalone gateway, which serves every other route from its origin. */
export const MODEL_GATEWAY_STANDALONE_HEALTH_PATH = `/api${MODEL_GATEWAY_ROUTES.health}` as const;
