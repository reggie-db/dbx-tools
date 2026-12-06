/** Persistent generated-brand history policy. */
import { fnvHashWithOptions } from "@dbx-tools/shared-core";
import {
  BrandHistoryEntrySchema,
  type BrandGenerationRequest,
  type BrandGenerationProgressEvent,
  type BrandHistoryEntry,
  type BrandPackage,
  type UpdateBrandHistoryRequest,
} from "@dbx-tools/shared-generator";

/** Add or replace one request-derived brand and retain the newest bounded list. */
export function updateBrandHistory(
  current: readonly BrandHistoryEntry[],
  request: BrandGenerationRequest,
  brandPackage: BrandPackage,
  limit: number,
  generatedAt: Date = new Date(),
  events?: readonly BrandGenerationProgressEvent[],
): BrandHistoryEntry[] {
  if (request.historyId && !current.some(({ id }) => id === request.historyId)) {
    throw new Error("Saved brand not found.");
  }
  const entry = BrandHistoryEntrySchema.parse({
    id: request.historyId ?? fnvHashWithOptions({ length: 7 }, request),
    request,
    generatedAt: generatedAt.toISOString(),
    package: brandPackage,
    ...(events ? { events } : {}),
  });
  return [entry, ...current.filter(({ id }) => id !== entry.id)].slice(0, limit);
}

/** Edit one saved brand in place, retaining its original request and research sources. */
export function editBrandHistory(
  current: readonly BrandHistoryEntry[],
  input: UpdateBrandHistoryRequest,
): BrandHistoryEntry[] | undefined {
  if (!current.some(({ id }) => id === input.id)) return undefined;
  return current.map((entry) =>
    entry.id === input.id
      ? BrandHistoryEntrySchema.parse({
          ...entry,
          package: { ...entry.package, brand: input.brand },
        })
      : entry,
  );
}
