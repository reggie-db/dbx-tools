/** OBO-only, fail-closed direct Genie diagnostic authorization. @module */
import { getCallerContext } from "@databricks/appkit";
import { createCache } from "@dbx-tools/cache";
import { workspaceObjectUrl } from "@dbx-tools/shared-core";
import {
  GenieDiagnosticRequestSchema,
  type GenieDiagnosticResponse,
} from "@dbx-tools/shared-mastra";

/** Maximum manager revocation exposure in the process-local capability cache. */
export const GENIE_DIAGNOSTIC_CACHE_TTL_MS = 30_000;
const managers = createCache({ maxEntries: 256, ttl: GENIE_DIAGNOSTIC_CACHE_TTL_MS });

/** Resolve one exact link only with a signed-in user's confirmed manager capability. */
export async function genieDiagnosticLink(
  spaceId: string,
  conversationId: unknown,
  signal?: AbortSignal,
): Promise<GenieDiagnosticResponse> {
  const parsed = GenieDiagnosticRequestSchema.safeParse({ conversationId });
  if (!parsed.success || signal?.aborted) return { url: null };
  try {
    const context = getCallerContext();
    if (!context?.principal.userId) return { url: null };
    const host = await context.client.getHost();
    const key = JSON.stringify([host, context.principal.userId, context.tokenFingerprint, spaceId]);
    const cached = await managers.get<boolean>(key);
    let manager = cached;
    if (manager === undefined) {
      const timeout = AbortSignal.timeout(5_000);
      const probeSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
      try {
        await context.client.genie.genieListConversations(
          { spaceId, includeAll: true, pageSize: 1 },
          { signal: probeSignal },
        );
        manager = true;
      } catch {
        manager = false;
      }
      if (probeSignal.aborted) return { url: null };
      await managers.set(key, manager);
    }
    if (!manager || signal?.aborted) return { url: null };
    return {
      url:
        workspaceObjectUrl(host, {
          kind: "genie_space",
          id: spaceId,
          conversationId: parsed.data.conversationId,
        }) ?? null,
    };
  } catch {
    return { url: null };
  }
}
