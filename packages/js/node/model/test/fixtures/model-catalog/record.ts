import type { CatalogModelRecord } from "@dbx-tools/dbx-model-catalog/browser";
import { parseModelCatalog } from "@dbx-tools/dbx-model-catalog/browser";

const catalog = parseModelCatalog(
  await Bun.file(new URL("./catalog.json", import.meta.url)).json(),
);
const base: CatalogModelRecord = {
  ...catalog.models["databricks-gpt-test"]!,
  id: "databricks-gpt-test",
};

/** Clone the deterministic schema-v16 record for a consumer package test. */
export function fixtureCatalogRecord(
  id: string,
  overrides: Partial<CatalogModelRecord> = {},
): CatalogModelRecord {
  return {
    ...base,
    id,
    name: id,
    aliases: [id, `system.ai.${id.replace(/^databricks-/, "")}`],
    ...overrides,
    capabilities: {
      ...base.capabilities,
      ...overrides.capabilities,
    },
    limits: {
      ...base.limits,
      ...overrides.limits,
    },
  };
}
