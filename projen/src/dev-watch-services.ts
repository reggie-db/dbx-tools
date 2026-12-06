/**
 * Resolve `dev:watch --watch-service` selections into {@link DevService} values.
 *
 * A selection is `<module>[#<export>]`. The module is a relative path or package
 * specifier resolved from the supervisor's working directory, so packages resolve
 * against the consuming workspace rather than the installed projen package. The
 * export defaults to `default` and may hold one service, an array of services, or
 * a zero-argument factory returning either.
 *
 * @module
 */

import { pathToFileURL } from "node:url";
import { isDevService, type DevService } from "@dbx-tools/core";

/** A parsed `<module>[#<export>]` selection. */
export interface DevServiceSelection {
  /** Module path or package specifier. */
  readonly module: string;
  /** Export holding the service, an array of services, or a factory. */
  readonly exportName: string;
}

/** Split one `--watch-service` value into its module and export. */
export function parseDevServiceSelection(selection: string): DevServiceSelection {
  const trimmed = selection.trim();
  const hash = trimmed.lastIndexOf("#");
  const module = (hash > 0 ? trimmed.slice(0, hash) : trimmed).trim();
  const exportName = (hash > 0 ? trimmed.slice(hash + 1) : "").trim() || "default";
  if (!module) throw new Error(`invalid dev service selection ${JSON.stringify(selection)}`);
  return { module, exportName };
}

function servicesFrom(value: unknown, label: string): DevService[] {
  const resolved = typeof value === "function" ? (value as () => unknown)() : value;
  const services = Array.isArray(resolved) ? resolved : [resolved];
  for (const service of services) {
    if (!isDevService(service)) {
      throw new Error(`${label} is not a dev service (expected { name, start() })`);
    }
  }
  return services as DevService[];
}

/** Import every selection from `cwd` and return its services in selection order. */
export async function loadDevServices(
  selections: readonly string[],
  cwd: string,
): Promise<DevService[]> {
  const services: DevService[] = [];
  for (const selection of selections) {
    const { module, exportName } = parseDevServiceSelection(selection);
    const path = Bun.resolveSync(module, cwd);
    const namespace = (await import(pathToFileURL(path).href)) as Record<string, unknown>;
    if (!(exportName in namespace)) {
      throw new Error(`${module} has no export ${JSON.stringify(exportName)}`);
    }
    services.push(...servicesFrom(namespace[exportName], `${module}#${exportName}`));
  }
  return services;
}
