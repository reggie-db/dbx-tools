/** Process-local live routing catalog shared with OpenCode selector plugins. */

import type { TierDefinition } from "@dbx-tools/dbx-model-catalog/browser";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import type { Location } from "@opencode/plugin";
import type { OpenCodeEvents } from "./_events.ts";

const REGISTRY_SYMBOL = Symbol.for("@dbx-tools/opencode-model-provider/live-routing-catalog-v1");
const AI_DECIDE_READY_SYMBOL = Symbol.for("@dbx-tools/opencode-model-provider/ai-decide-ready-v1");

/** Workspace-effective models and catalog-owned group definitions used for routing. */
export interface LiveDatabricksRoutingCatalog {
  readonly events?: Pick<OpenCodeEvents, "select" | "decision" | "allow">;
  readonly models: ReadonlyMap<string, ServingEndpointSummary>;
  readonly definitions: readonly TierDefinition[];
}

interface LiveCatalogEntry {
  readonly events?: LiveDatabricksRoutingCatalog["events"];
  readonly owner: object;
  models: Map<string, ServingEndpointSummary>;
  definitions: TierDefinition[];
}

interface LiveCatalogRegistry {
  readonly locations: Map<string, LiveCatalogEntry>;
}

interface AiDecideReadyEntry {
  readonly owner: object;
}

interface AiDecideReadyRegistry {
  readonly locations: Map<string, AiDecideReadyEntry>;
}

/** Mutable registration owned by one model-provider plugin instance. */
export interface LiveDatabricksRoutingRegistration {
  /** Replace the workspace-effective models and eligible catalog group definitions. */
  replace(catalog: LiveDatabricksRoutingCatalog): void;
  /** Remove this registration without clearing a newer replacement. */
  dispose(): void;
}

/** Mutable readiness registration owned by one AI Decide plugin instance. */
export interface AiDecideReadyRegistration {
  /** Remove this registration without clearing a newer replacement. */
  dispose(): void;
}

/** Register the live Databricks routing catalog for one OpenCode location. */
export function registerLiveDatabricksRoutingCatalog(
  location: Pick<Location.Info, "directory" | "workspaceID">,
  events?: LiveDatabricksRoutingCatalog["events"],
): LiveDatabricksRoutingRegistration {
  const registry = liveCatalogRegistry();
  const key = locationKey(location);
  const owner = {};
  const entry: LiveCatalogEntry = { owner, events, models: new Map(), definitions: [] };
  registry.locations.set(key, entry);
  return {
    replace(catalog) {
      if (registry.locations.get(key)?.owner !== owner) return;
      entry.models = new Map(catalog.models);
      entry.definitions = structuredClone([...catalog.definitions]);
    },
    dispose() {
      if (registry.locations.get(key)?.owner === owner) registry.locations.delete(key);
    },
  };
}

/**
 * Read the live catalog used by routing.
 *
 * `undefined` means no provider plugin published discovery state. An empty
 * model map means discovery completed with no eligible models.
 */
export function liveDatabricksRoutingCatalog(
  location: Pick<Location.Info, "directory" | "workspaceID">,
): LiveDatabricksRoutingCatalog | undefined {
  const entry = liveCatalogRegistry().locations.get(locationKey(location));
  return entry
    ? {
        models: entry.models,
        events: entry.events,
        definitions: entry.definitions,
      }
    : undefined;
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

function liveCatalogRegistry(): LiveCatalogRegistry {
  const root = globalThis as typeof globalThis & {
    [REGISTRY_SYMBOL]?: LiveCatalogRegistry;
  };
  return (root[REGISTRY_SYMBOL] ??= { locations: new Map() });
}

function aiDecideReadyRegistry(): AiDecideReadyRegistry {
  const root = globalThis as typeof globalThis & {
    [AI_DECIDE_READY_SYMBOL]?: AiDecideReadyRegistry;
  };
  return (root[AI_DECIDE_READY_SYMBOL] ??= { locations: new Map() });
}
