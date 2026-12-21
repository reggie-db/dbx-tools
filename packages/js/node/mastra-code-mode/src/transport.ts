/**
 * Resolve the Mastra Code Mode execution transport for the running runtime.
 *
 * Transports are optional peers: `@mastra/isolated-vm` needs a supported
 * Node.js shape and `@mastra/quickjs` runs on Bun and recent Node.js.
 *
 * @module
 */
import { type Logger, log, toError } from "@dbx-tools/shared-core";
import type { CodeModeTransport } from "@mastra/core/tools";
import { z } from "zod";

const ISOLATED_VM_PACKAGE = "@mastra/isolated-vm";
const QUICKJS_PACKAGE = "@mastra/quickjs";

/** A concrete transport implementation. */
export const CodeModeProviderSchema = z
  .enum(["isolated-vm", "quickjs"])
  .describe("Concrete Code Mode transport implementation.");
export type CodeModeProvider = z.infer<typeof CodeModeProviderSchema>;

/** `auto` tries each provider in order and disables Code Mode when none is usable. */
export const CodeModeTransportNameSchema = z
  .enum(["auto", "isolated-vm", "quickjs"])
  .describe("Code Mode transport selection.");
export type CodeModeTransportName = z.infer<typeof CodeModeTransportNameSchema>;

/** Why a provider could not be used. */
export const CodeModeFailureCategorySchema = z
  .enum(["unsupported-runtime", "dependency-unavailable", "construction-failed"])
  .describe("Reason a Code Mode provider is unavailable.");
export type CodeModeFailureCategory = z.infer<typeof CodeModeFailureCategorySchema>;

/** A provider that cannot run, with the reason and any underlying error. */
export interface CodeModeProviderFailure {
  readonly category: CodeModeFailureCategory;
  readonly provider: CodeModeProvider;
  readonly error?: Error;
}

/** A usable transport and the provider that supplied it. */
export interface ResolvedCodeModeTransport {
  readonly provider: CodeModeProvider;
  readonly transport: CodeModeTransport;
}

/** Raised when an explicitly requested transport cannot be used. */
export class CodeModeTransportError extends Error {
  constructor(readonly failure: CodeModeProviderFailure) {
    const runtime = process.versions.bun
      ? `Bun ${process.versions.bun}`
      : `${process.release.name} ${process.versions.node}`;
    const install = `bun add ${failure.provider === "isolated-vm" ? ISOLATED_VM_PACKAGE : QUICKJS_PACKAGE}`;
    const reason =
      failure.category === "unsupported-runtime"
        ? `is not supported by ${runtime}`
        : failure.category === "dependency-unavailable"
          ? "could not be loaded"
          : "could not be initialized";
    super(
      `Code Mode transport "${failure.provider}" ${reason}. Install the optional transport with \`${install}\` and use a supported runtime.`,
      failure.error ? { cause: failure.error } : undefined,
    );
    this.name = "CodeModeTransportError";
  }
}

/** Whether this process matches isolated-vm's supported shape. */
export function supportsIsolatedVm(): boolean {
  if (process.versions.bun || process.release.name !== "node" || process.platform !== "linux") {
    return false;
  }
  const nodeMajor = Number.parseInt(process.versions.node.split(".")[0] ?? "", 10);
  if (!Number.isFinite(nodeMajor) || nodeMajor < 20 || nodeMajor >= 25) return false;
  const nodeOptions = process.env.NODE_OPTIONS?.split(/\s+/) ?? [];
  return [...process.execArgv, ...nodeOptions].includes("--no-node-snapshot");
}

/** Whether this runtime satisfies QuickJS' published engine floor. */
export function supportsQuickJs(): boolean {
  if (process.versions.bun) return true;
  if (process.release.name !== "node") return false;
  const [majorText, minorText] = process.versions.node.split(".");
  const major = Number.parseInt(majorText ?? "", 10);
  const minor = Number.parseInt(minorText ?? "", 10);
  return (
    Number.isFinite(major) &&
    Number.isFinite(minor) &&
    (major > 20 || (major === 20 && minor >= 19))
  );
}

/** Loaders for the optional transport packages. Override in tests. */
export interface CodeModeTransportLoaders {
  isolatedVm(): Promise<{ IsolatedVmCodeModeTransport: new () => CodeModeTransport }>;
  quickJs(): Promise<{ QuickJsCodeModeTransport: new () => CodeModeTransport }>;
}

let isolatedVmModule:
  Promise<{ IsolatedVmCodeModeTransport: new () => CodeModeTransport }> | undefined;
let quickJsModule: Promise<{ QuickJsCodeModeTransport: new () => CodeModeTransport }> | undefined;

const DEFAULT_LOADERS: CodeModeTransportLoaders = {
  isolatedVm: () => (isolatedVmModule ??= import(/* @vite-ignore */ ISOLATED_VM_PACKAGE)),
  quickJs: () => (quickJsModule ??= import(/* @vite-ignore */ QUICKJS_PACKAGE)),
};

/** Try one provider without applying fallback policy. */
export async function tryCodeModeProvider(
  provider: CodeModeProvider,
  loaders: CodeModeTransportLoaders = DEFAULT_LOADERS,
): Promise<ResolvedCodeModeTransport | CodeModeProviderFailure> {
  const supported = provider === "isolated-vm" ? supportsIsolatedVm() : supportsQuickJs();
  if (!supported) return { category: "unsupported-runtime", provider };
  let transport: CodeModeTransport;
  try {
    if (provider === "isolated-vm") {
      const module = await loaders.isolatedVm();
      try {
        transport = new module.IsolatedVmCodeModeTransport();
      } catch (error) {
        return { category: "construction-failed", provider, error: toError(error) };
      }
    } else {
      const module = await loaders.quickJs();
      try {
        transport = new module.QuickJsCodeModeTransport();
      } catch (error) {
        return { category: "construction-failed", provider, error: toError(error) };
      }
    }
  } catch (error) {
    return { category: "dependency-unavailable", provider, error: toError(error) };
  }
  return { provider, transport };
}

function isFailure(
  result: ResolvedCodeModeTransport | CodeModeProviderFailure,
): result is CodeModeProviderFailure {
  return "category" in result;
}

/** Options for {@link resolveCodeModeTransport}. */
export interface ResolveCodeModeTransportOptions {
  logger?: Logger;
  loaders?: CodeModeTransportLoaders;
}

/**
 * Resolve the configured transport once.
 *
 * An explicit provider throws {@link CodeModeTransportError} when unusable.
 * `auto` tries isolated-vm, then QuickJS, and resolves to `undefined` when
 * neither can run, so Code Mode stays an optional capability.
 */
export async function resolveCodeModeTransport(
  name: CodeModeTransportName,
  options: ResolveCodeModeTransportOptions = {},
): Promise<ResolvedCodeModeTransport | undefined> {
  const logger = options.logger ?? log.logger("code-mode:transport");
  const providers: readonly CodeModeProvider[] =
    name === "auto" ? ["isolated-vm", "quickjs"] : [name];
  const failures: CodeModeProviderFailure[] = [];
  for (const provider of providers) {
    const result = await tryCodeModeProvider(provider, options.loaders);
    if (!isFailure(result)) {
      logger.info("transport selected", { provider });
      return result;
    }
    if (name !== "auto") throw new CodeModeTransportError(result);
    failures.push(result);
    const fields = {
      category: result.category,
      provider,
      ...(result.error ? { error: result.error } : {}),
    };
    if (result.category === "unsupported-runtime") {
      logger.info("automatic transport unsupported", fields);
    } else {
      logger.warn("automatic transport unavailable", fields);
    }
  }
  logger.info("automatic Code Mode disabled", {
    reasons: failures.map(({ category, provider }) => ({ category, provider })),
  });
  return undefined;
}
