/** Process-local live routing eligibility shared with OpenCode selector plugins. */

import type { Location } from "@opencode/plugin";

const REGISTRY_SYMBOL = Symbol.for("@dbx-tools/opencode-model-provider/live-models");

interface LiveModelEntry {
  readonly owner: object;
  readonly ids: Set<string>;
}

interface LiveModelRegistry {
  readonly locations: Map<string, LiveModelEntry>;
}

/** Mutable registration owned by one model-provider plugin instance. */
export interface LiveDatabricksRoutingRegistration {
  /** Replace the live model IDs eligible for OpenCode coding-agent routing. */
  replace(ids: Iterable<string>): void;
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
  const entry: LiveModelEntry = { owner, ids: new Set() };
  registry.locations.set(key, entry);
  return {
    replace(ids) {
      if (registry.locations.get(key)?.owner !== owner) return;
      entry.ids.clear();
      for (const id of ids) entry.ids.add(id);
    },
    dispose() {
      if (registry.locations.get(key)?.owner === owner) registry.locations.delete(key);
    },
  };
}

/**
 * Read live model IDs eligible for coding-agent routing in this location.
 *
 * `undefined` means no provider plugin published discovery state, so a
 * separately installed AI Decide plugin can retain its native-registry
 * behavior. An empty set means live discovery completed with no eligible
 * models.
 */
export function liveDatabricksRoutingModelIDs(
  location: Pick<Location.Info, "directory" | "workspaceID">,
): ReadonlySet<string> | undefined {
  return liveModelRegistry().locations.get(locationKey(location))?.ids;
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
