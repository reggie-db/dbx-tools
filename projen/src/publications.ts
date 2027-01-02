/** Wait for release artifacts to become visible in public package registries. */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { log, poll, mapConcurrent, toError } from "@dbx-tools/shared-core";
import {
  PUBLICATION_REQUEST_TIMEOUT_SECONDS,
  PUBLICATION_WAIT_INTERVAL_SECONDS,
  PUBLICATION_WAIT_TIMEOUT_SECONDS,
} from "./release-context.ts";

const logger = log.logger("projen:publications");

/** Registry requests that run at once when no other limit is given. */
export const DEFAULT_PUBLICATION_CONCURRENCY = 8;

/** One public artifact group checked during on-demand verification. */
export interface PublicationProbe {
  /** Human-readable package identity used in progress and timeout messages. */
  readonly label: string;
  /** Return true only when the exact expected public artifact is available. */
  available(signal: AbortSignal): boolean | PromiseLike<boolean>;
}

/** Timing and concurrency controls for on-demand publication verification. */
export interface PublicationWaitOptions {
  readonly concurrency?: number;
  readonly intervalMs?: number;
  readonly requestTimeoutMs?: number;
  readonly timeoutMs?: number;
}

/** Human-readable state for one sorted set of unresolved publications. */
export function publicationWaitMessage(probes: readonly PublicationProbe[]): string {
  const labels = probes.map(({ label }) => label).sort((left, right) => left.localeCompare(right));
  return `waiting for ${labels.length} public publication${labels.length === 1 ? "" : "s"} - ${labels.join(", ")}`;
}

/** Poll every unresolved publication concurrently and stop after one shared timeout. */
export async function waitForPublications(
  probes: readonly PublicationProbe[],
  options: PublicationWaitOptions = {},
): Promise<void> {
  if (probes.length === 0) throw new Error("No public publications were provided");
  const concurrency = options.concurrency ?? DEFAULT_PUBLICATION_CONCURRENCY;
  const requestTimeoutMs = options.requestTimeoutMs ?? PUBLICATION_REQUEST_TIMEOUT_SECONDS * 1_000;
  const errors = new Map<string, Error>();
  let pending = [...probes].sort((left, right) => left.label.localeCompare(right.label));
  let previousPending = "";
  try {
    for await (const unavailable of poll<PublicationProbe[]>(
      async ({ signal }) => {
        const results = await mapConcurrent(
          pending,
          async (probe) => {
            try {
              const available = await probe.available(
                AbortSignal.any([signal, AbortSignal.timeout(requestTimeoutMs)]),
              );
              if (available) errors.delete(probe.label);
              return { available, probe };
            } catch (error) {
              errors.set(probe.label, toError(error));
              return { available: false, probe };
            }
          },
          { concurrency },
        );
        return results
          .filter(({ available }) => !available)
          .map(({ probe }) => probe)
          .sort((left, right) => left.label.localeCompare(right.label));
      },
      {
        intervalMs: options.intervalMs ?? PUBLICATION_WAIT_INTERVAL_SECONDS * 1_000,
        timeoutMs: options.timeoutMs ?? PUBLICATION_WAIT_TIMEOUT_SECONDS * 1_000,
        predicate: (unavailable) => unavailable.length > 0,
      },
    )) {
      pending = unavailable;
      const pendingKey = pending.map(({ label }) => label).join("\0");
      if (pending.length > 0 && pendingKey !== previousPending) {
        logger.info(publicationWaitMessage(pending));
      }
      previousPending = pendingKey;
    }
  } catch (error) {
    if (pending.length === 0) throw error;
    const details = pending
      .map((probe) => {
        const failure = errors.get(probe.label);
        return failure ? `${probe.label}: ${failure.message}` : probe.label;
      })
      .join("\n");
    throw new Error(`Publications did not become available:\n${details}`, { cause: error });
  }
  logger.info(`verified ${probes.length} public publication${probes.length === 1 ? "" : "s"}`);
}

/** Every wheel and source distribution below a directory. */
export function distributionFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return distributionFiles(path);
    return entry.name.endsWith(".whl") || entry.name.endsWith(".tar.gz") ? [path] : [];
  });
}
