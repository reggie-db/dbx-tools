/** Process-local live routing eligibility shared with OpenCode selector plugins. */

import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import type { Location } from "@opencode/plugin";

const REGISTRY_SYMBOL = Symbol.for("@dbx-tools/opencode-model-provider/live-models-v2");

interface LiveModelEntry {
  readonly owner: object;
  readonly models: Map<string, ServingEndpointSummary>;
}

interface LiveModelRegistry {
  readonly locations: Map<string, LiveModelEntry>;
}

/** Mutable registration owned by one model-provider plugin instance. */
export interface LiveDatabricksRoutingRegistration {
  /** Replace the live catalog-backed models eligible for coding-agent routing. */
  replace(models: Iterable<readonly [string, ServingEndpointSummary]>): void;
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

function locationKey(location: Pick<Location.Info, "directory" | "workspaceID">): string {
  return `${location.workspaceID ?? ""}\0${location.directory}`;
}

function liveModelRegistry(): LiveModelRegistry {
  const root = globalThis as typeof globalThis & {
    [REGISTRY_SYMBOL]?: LiveModelRegistry;
  };
  return (root[REGISTRY_SYMBOL] ??= { locations: new Map() });
}
