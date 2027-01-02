#!/usr/bin/env -S bun
/** Verify one release batch against public package registries on demand. */
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { z } from "zod";
import { runTaskMain } from "./cli.ts";
import { pythonDistributionName } from "../src/_python-distribution.ts";
import {
  npmReleaseMatches,
  publishedNpmRelease,
  readNpmArchiveIdentity,
} from "../src/npm-release.ts";
import {
  DEFAULT_PUBLICATION_CONCURRENCY,
  distributionFiles,
  waitForPublications,
  type PublicationProbe,
} from "../src/publications.ts";
import {
  PUBLIC_PYPI_REGISTRY_URL,
  PUBLICATION_REQUEST_TIMEOUT_SECONDS,
  PUBLICATION_WAIT_INTERVAL_SECONDS,
  PUBLICATION_WAIT_TIMEOUT_SECONDS,
} from "../src/release-context.ts";

const PypiReleaseSchema = z
  .object({
    urls: z
      .array(
        z
          .object({
            filename: z.string().describe("Published distribution filename"),
            digests: z
              .object({
                sha256: z.string().describe("Published distribution SHA-256 digest"),
              })
              .describe("Published distribution digests"),
          })
          .describe("One published Python distribution"),
      )
      .describe("Published Python distributions"),
  })
  .describe("PyPI release metadata");

interface PypiReleaseIdentity {
  readonly files: ReadonlyMap<string, string>;
  readonly name: string;
  readonly version: string;
}

function npmPublicationProbes(directory: string, version: string): PublicationProbe[] {
  return readdirSync(directory)
    .filter((file) => file.endsWith(".tgz"))
    .sort()
    .map((file) => {
      const local = readNpmArchiveIdentity(join(directory, file));
      if (local.version !== version) {
        throw new Error(`${local.name} archive carries ${local.version}, expected ${version}`);
      }
      return {
        label: `${local.name}@${local.version}`,
        available: async (signal: AbortSignal) =>
          npmReleaseMatches(local, await publishedNpmRelease(local.name, local.version, signal)),
      };
    });
}

function pypiReleaseIdentities(directory: string, version: string): PypiReleaseIdentity[] {
  const releases = new Map<string, Map<string, string>>();
  for (const path of distributionFiles(directory)) {
    const name = pythonDistributionName(path, version);
    const files = releases.get(name) ?? new Map<string, string>();
    const filename = basename(path);
    files.set(filename, createHash("sha256").update(readFileSync(path)).digest("hex"));
    releases.set(name, files);
  }
  return [...releases]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, files]) => ({ files, name, version }));
}

function pypiPublicationProbes(directory: string, version: string): PublicationProbe[] {
  return pypiReleaseIdentities(directory, version).map((local) => ({
    label: `${local.name}==${local.version}`,
    available: async (signal: AbortSignal) => {
      const response = await fetch(
        `${PUBLIC_PYPI_REGISTRY_URL}/${encodeURIComponent(local.name)}/${encodeURIComponent(local.version)}/json`,
        {
          headers: { accept: "application/json" },
          signal,
        },
      );
      if (response.status === 404) return false;
      if (!response.ok) {
        throw new Error(
          `PyPI lookup failed for ${local.name}==${local.version}: ${response.status}`,
        );
      }
      const published = PypiReleaseSchema.parse(await response.json());
      const publishedFiles = new Map(
        published.urls.map(({ filename, digests }) => [filename, digests.sha256]),
      );
      for (const [filename, digest] of local.files) {
        const publishedDigest = publishedFiles.get(filename);
        if (!publishedDigest) return false;
        if (publishedDigest !== digest) {
          throw new Error(
            `PyPI content does not match ${local.name}==${local.version} ${filename}`,
          );
        }
      }
      return true;
    },
  }));
}

export const VerifyPublicationsOptionsSchema = z
  .object({
    version: z.string().trim().min(1).describe("Expected public release version"),
    npmDirectory: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Directory containing released npm archives"),
    pypiDirectory: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Directory containing released Python distributions"),
    concurrency: z.coerce
      .number()
      .int()
      .positive()
      .default(DEFAULT_PUBLICATION_CONCURRENCY)
      .describe("Maximum concurrent public registry checks"),
    intervalSeconds: z.coerce
      .number()
      .positive()
      .default(PUBLICATION_WAIT_INTERVAL_SECONDS)
      .describe("Delay between shared publication checks"),
    timeoutSeconds: z.coerce
      .number()
      .positive()
      .default(PUBLICATION_WAIT_TIMEOUT_SECONDS)
      .describe("Maximum time to wait for the complete publication batch"),
    requestTimeoutSeconds: z.coerce
      .number()
      .positive()
      .default(PUBLICATION_REQUEST_TIMEOUT_SECONDS)
      .describe("Maximum duration of one public registry request"),
  })
  .refine((options) => options.npmDirectory || options.pypiDirectory, {
    message: "At least one publication directory is required",
  })
  .describe("Options for on-demand public package verification");

/** Parse expected release artifacts and wait for their public registry records. */
export const main = await runTaskMain(
  import.meta,
  VerifyPublicationsOptionsSchema,
  async (options) => {
    const probes = [
      ...(options.npmDirectory
        ? npmPublicationProbes(resolve(options.npmDirectory), options.version)
        : []),
      ...(options.pypiDirectory
        ? pypiPublicationProbes(resolve(options.pypiDirectory), options.version)
        : []),
    ];
    await waitForPublications(probes, {
      concurrency: options.concurrency,
      intervalMs: options.intervalSeconds * 1_000,
      requestTimeoutMs: options.requestTimeoutSeconds * 1_000,
      timeoutMs: options.timeoutSeconds * 1_000,
    });
  },
);
