/**
 * Snapshot `process.env`, diff after auto-config, and format deltas as
 * eval-able shell `export` / Windows `set` lines or JSON.
 *
 * @module
 */

import { log } from "@dbx-tools/shared-core";
import { z } from "zod";
import { autoConfigure } from "./auto-configure.ts";

export const EnvExportFormatSchema = z
  .preprocess(
    (value) => {
      if (typeof value !== "string") return value;
      const normalized = value.trim().toLowerCase();
      if (["export", "shell", "nix", "bash"].includes(normalized)) return "export";
      if (["windows", "win", "cmd"].includes(normalized)) return "windows";
      return normalized;
    },
    z.enum(["export", "windows", "json"]),
  )
  .describe("Environment export output format.");

export type EnvExportFormat = z.output<typeof EnvExportFormatSchema>;

/** Shallow copy of the current process environment. */
export function snapshotEnv(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

/**
 * Keys whose values were added, changed, or cleared between snapshots. A key
 * that went from a non-blank value to blank/removed is emitted with an empty
 * value so it can be unset. Keys that were already blank/absent and stayed that
 * way are omitted.
 */
export function diffEnv(
  before: Record<string, string>,
  after: Record<string, string>,
): Record<string, string> {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const out: Record<string, string> = {};
  for (const key of [...keys].sort()) {
    // Treat a removed key as blank so a non-blank -> blank/removed transition is a delta.
    const prev = before[key] ?? "";
    const next = after[key] ?? "";
    if (next !== prev) {
      out[key] = next;
    }
  }
  return out;
}

/** Select Windows `set` output on Windows and POSIX `export` output elsewhere. */
export function defaultEnvExportFormat(
  platform: NodeJS.Platform = process.platform,
): EnvExportFormat {
  return platform === "win32" ? "windows" : "export";
}

export const EnvCommandOptionsSchema = z
  .object({
    format: EnvExportFormatSchema.default(defaultEnvExportFormat()).describe(
      "Output format: export, windows, or json.",
    ),
    quiet: z.boolean().default(false).describe("Suppress auto-config log output."),
  })
  .strict()
  .describe("Options for exporting the AppKit auto-config environment.");

export type EnvCommandOptions = z.output<typeof EnvCommandOptionsSchema>;

function escapeExportValue(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/\$/g, "\\$")
    .replace(/`/g, "\\`");
}

function escapeWindowsSetValue(value: string): string {
  if (/[\s"&|<>^]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

/**
 * Format env entries for the requested output style. An empty map prints
 * nothing (no trailing newline).
 */
export function formatEnvExport(env: Record<string, string>, format: EnvExportFormat): string {
  const entries = Object.entries(env).sort(([a], [b]) => a.localeCompare(b));
  if (entries.length === 0) {
    return "";
  }

  switch (format) {
    case "json":
      return `${JSON.stringify(Object.fromEntries(entries), null, 2)}\n`;
    case "windows":
      return (
        entries.map(([key, value]) => `set ${key}=${escapeWindowsSetValue(value)}`).join("\n") +
        "\n"
      );
    case "export":
      return (
        entries.map(([key, value]) => `export ${key}="${escapeExportValue(value)}"`).join("\n") +
        "\n"
      );
    default:
      throw new Error(`Unknown env export format: ${format satisfies never}`);
  }
}

/** Normalize CLI format aliases to a supported export format. */
export function parseEnvExportFormat(value: string): EnvExportFormat {
  return EnvExportFormatSchema.parse(value);
}

const logger = log.logger("appkit-env");

/** Run auto-configuration and format the changed environment variables. */
export async function exportAppKitEnv(opts: EnvCommandOptions): Promise<string> {
  if (opts.quiet) {
    process.env.LOG_LEVEL = "error";
  }

  logger.debug("Snapshotting env vars");
  const before = snapshotEnv();
  await autoConfigure({ autoConfigure: "env" });
  const changes = diffEnv(before, snapshotEnv());

  return formatEnvExport(changes, opts.format);
}
