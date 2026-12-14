/** Process-local live routing eligibility shared with OpenCode selector plugins. */

import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import type { Location } from "@opencode/plugin";

const REGISTRY_SYMBOL = Symbol.for("@dbx-tools/opencode-model-provider/live-models-v2");
const AI_DECIDE_READY_SYMBOL = Symbol.for("@dbx-tools/opencode-model-provider/ai-decide-ready-v1");

interface LiveModelEntry {
  readonly owner: object;
  readonly models: Map<string, ServingEndpointSummary>;
}

interface LiveModelRegistry {
  readonly locations: Map<string, LiveModelEntry>;
}

interface AiDecideReadyEntry {
  readonly owner: object;
}

interface AiDecideReadyRegistry {
  readonly locations: Map<string, AiDecideReadyEntry>;
}

/** Mutable registration owned by one model-provider plugin instance. */
export interface LiveDatabricksRoutingRegistration {
  /** Replace the live catalog-backed models eligible for coding-agent routing. */
  replace(models: Iterable<readonly [string, ServingEndpointSummary]>): void;
  /** Remove this registration without clearing a newer replacement. */
  dispose(): void;
}

/** Mutable readiness registration owned by one AI Decide plugin instance. */
export interface AiDecideReadyRegistration {
  /** Remove this registration without clearing a newer replacement. */
  dispose(): void;
}

/** Register the live Databricks model set for one OpenCode location. */
export function registerLiveDatabricksRoutingModels(
  location: Pick<Location.Info, "directory" | "workspaceID">,
): LiveDatabricksRoutingRegistration {
  const registry = liveModelRegistry();
  const key = locationKey(location);
  const owner = {};
  const entry: LiveModelEntry = { owner, models: new Map() };
  registry.locations.set(key, entry);
  return {
    replace(models) {
      if (registry.locations.get(key)?.owner !== owner) return;
      entry.models.clear();
      for (const [id, endpoint] of models) entry.models.set(id, endpoint);
    },
    dispose() {
      if (registry.locations.get(key)?.owner === owner) registry.locations.delete(key);
    },
  };
}

/**
 * Read live catalog-backed models eligible for coding-agent routing.
 *
 * `undefined` means no provider plugin published discovery state, so a
 * separately installed AI Decide plugin can retain its native-registry
 * behavior. An empty map means live discovery completed with no eligible
 * models.
 */
export function liveDatabricksRoutingModels(
  location: Pick<Location.Info, "directory" | "workspaceID">,
): ReadonlyMap<string, ServingEndpointSummary> | undefined {
  return liveModelRegistry().locations.get(locationKey(location))?.models;
}

/** Mark AI Decide ready to resolve virtual selectors for one OpenCode location. */
export function registerAiDecideReady(
  location: Pick<Location.Info, "directory" | "workspaceID">,
): AiDecideReadyRegistration {
  const registry = aiDecideReadyRegistry();
  const key = locationKey(location);
  const owner = {};
  registry.locations.set(key, { owner });
  return {
    dispose() {
      if (registry.locations.get(key)?.owner === owner) registry.locations.delete(key);
    },
  };
}

/** Whether AI Decide has completed setup for one OpenCode location. */
export function aiDecideReady(location: Pick<Location.Info, "directory" | "workspaceID">): boolean {
  return aiDecideReadyRegistry().locations.has(locationKey(location));
}

function locationKey(location: Pick<Location.Info, "directory" | "workspaceID">): string {
  return `${location.workspaceID ?? ""}\0${location.directory}`;
}

function liveModelRegistry(): LiveModelRegistry {
  const root = globalThis as typeof globalThis & {
    [REGISTRY_SYMBOL]?: LiveModelRegistry;
  };
  return (root[REGISTRY_SYMBOL] ??= { locations: new Map() });
}

function aiDecideReadyRegistry(): AiDecideReadyRegistry {
  const root = globalThis as typeof globalThis & {
    [AI_DECIDE_READY_SYMBOL]?: AiDecideReadyRegistry;
  };
  return (root[AI_DECIDE_READY_SYMBOL] ??= { locations: new Map() });
}
