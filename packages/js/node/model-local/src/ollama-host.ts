/**
 * The machine-facing side of local models: hardware, disk, binaries and the server process.
 *
 * {@link LocalModelHost} is the seam tests and embedders replace.
 *
 * @module
 */

import { statfs } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

import { bin, exec, supervisor, type BinOptions, type BinSource } from "@dbx-tools/core";
import { log, toError } from "@dbx-tools/shared-core";
import systeminformation from "systeminformation";

import type { Gpu, Hardware, ModelMemory } from "./model-fit.ts";
import {
  GGUF_PARSER_ASSETS,
  GGUF_PARSER_VERSION,
  OLLAMA_ASSETS,
  OLLAMA_VERSION,
  type OllamaAsset,
} from "./ollama-release.ts";

const logger = log.logger("model-local:host");
const MIB = 1024 ** 2;
const ESTIMATE_TIMEOUT_MS = 60_000;

/** How to obtain Ollama when none is installed. */
export interface OllamaInstall {
  /** Release to install. A version other than the pinned one requires `source`. */
  readonly version?: string;
  /** Archive location, such as an internal mirror, with its SHA-256 digest. */
  readonly source?: BinSource;
  /** Directory holding managed versions. Defaults to `~/.dbx-tools/ollama`. */
  readonly dir?: string;
}

/** Everything local models need from the machine. */
export interface LocalModelHost {
  readonly fetch: typeof fetch;
  hardware(): Promise<Hardware>;
  freeDiskBytes(path: string): Promise<number>;
  /** An installed Ollama executable at or above `minVersion`, without installing one. */
  findRuntime(minVersion: string, install?: OllamaInstall): Promise<string | undefined>;
  /** Archive size of the runtime download, when known. */
  runtimeDownloadBytes(install?: OllamaInstall): number | undefined;
  installRuntime(
    install: OllamaInstall | undefined,
    onProgress?: BinOptions["onProgress"],
  ): Promise<string>;
  estimateMemory(model: string, contextLength: number): Promise<ModelMemory | undefined>;
  /** Run `ollama serve` until stopped. The child must not keep this process alive. */
  startServer(executable: string, env: NodeJS.ProcessEnv): { stop(): Promise<void> };
  /** Schedule `run` without keeping the process alive. Returns the cancel function. */
  setTimer(run: () => void, delayMs: number): () => void;
}

/** Read the client version from `ollama --version`, which may also report a server version. */
export function parseOllamaVersion(output: {
  readonly stdout: string;
  readonly stderr: string;
}): string | undefined {
  const text = `${output.stdout}\n${output.stderr}`;
  return (text.match(/client version is (\S+)/i) ?? text.match(/version is (\S+)/i))?.[1];
}

function platformKey(): string {
  return `${process.platform}-${process.arch}`;
}

function ollamaAsset(): OllamaAsset {
  const asset = OLLAMA_ASSETS[platformKey()];
  if (!asset) throw new Error(`no managed Ollama release for ${platformKey()}`);
  return asset;
}

function runtimeLocation(install: OllamaInstall = {}) {
  const asset = ollamaAsset();
  const version = install.version ?? OLLAMA_VERSION;
  const root = join(install.dir ?? join(homedir(), ".dbx-tools", "ollama"), version);
  const path = join(root, asset.entrypoint);
  return { asset, version, destination: { root, binDir: dirname(path), path } };
}

async function runtimeVersion(executable: string): Promise<string | undefined> {
  try {
    const result = await exec.spawn(executable, ["--version"], {
      stdin: "ignore",
      stdout: "capture",
      stderr: "capture",
    });
    return parseOllamaVersion({ stdout: result.stdout ?? "", stderr: result.stderr ?? "" });
  } catch (error) {
    logger.debug("ollama version check failed", { executable, error: toError(error) });
    return undefined;
  }
}

async function probeHardware(): Promise<Hardware> {
  const [memory, graphics] = await Promise.all([
    systeminformation.mem(),
    systeminformation.graphics(),
  ]);
  const gpus = graphics.controllers.map((controller): Gpu => {
    // Integrated Intel graphics report a carve-out that Ollama does not use.
    const dedicated = /nvidia|amd|advanced micro/i.test(controller.vendor);
    return {
      vendor: controller.vendor,
      model: controller.model,
      ...(dedicated && controller.vram ? { vramBytes: controller.vram * MIB } : {}),
    };
  });
  return {
    platform: process.platform,
    arch: process.arch,
    ramBytes: memory.total,
    availableRamBytes: memory.available,
    unifiedMemory: process.platform === "darwin" && process.arch === "arm64",
    gpus,
  };
}

/** Free bytes on the volume that would hold `path`, which need not exist yet. */
async function freeDiskBytes(path: string): Promise<number> {
  try {
    const stats = await statfs(path);
    return stats.bavail * stats.bsize;
  } catch (error) {
    const parent = dirname(path);
    if (parent === path) throw error;
    return freeDiskBytes(parent);
  }
}

async function estimatorPath(): Promise<string> {
  const asset = GGUF_PARSER_ASSETS[platformKey()];
  if (!asset) throw new Error(`no memory estimator for ${platformKey()}`);
  const name = process.platform === "win32" ? "gguf-parser.exe" : "gguf-parser";
  const installed = await bin.ensure(
    name,
    {
      url: `https://github.com/gpustack/gguf-parser-go/releases/download/v${GGUF_PARSER_VERSION}/${asset.file}`,
      sha256: asset.sha256,
    },
    { homeDir: join(homedir(), ".dbx-tools"), minVersion: GGUF_PARSER_VERSION },
  );
  return installed.path;
}

/** Read accelerator and host bytes from `gguf-parser --estimate --json` output. */
export function parseEstimate(output: string): ModelMemory | undefined {
  try {
    const item = JSON.parse(output)?.estimate?.items?.[0];
    const vrams: { nonuma?: number }[] = item?.vrams ?? [];
    const gpuBytes = vrams.reduce((total, vram) => total + (vram.nonuma ?? 0), 0);
    return gpuBytes > 0 ? { gpuBytes, hostBytes: item.ram?.nonuma ?? 0 } : undefined;
  } catch {
    // The estimator prints a plain-text error and still exits zero.
    return undefined;
  }
}

async function estimateMemory(
  model: string,
  contextLength: number,
): Promise<ModelMemory | undefined> {
  try {
    const result = await exec.spawn(
      await estimatorPath(),
      [`--ol-model=${model}`, `--ctx-size=${contextLength}`, "--estimate", "--json"],
      { stdin: "ignore", stdout: "capture", stderr: "ignore", timeout: ESTIMATE_TIMEOUT_MS },
    );
    return parseEstimate(result.stdout ?? "");
  } catch (error) {
    logger.warn("memory estimate failed", { model, error: toError(error) });
    return undefined;
  }
}

/** The host for this machine. */
export function localModelHost(): LocalModelHost {
  return {
    fetch: globalThis.fetch,
    hardware: probeHardware,
    freeDiskBytes,
    estimateMemory,

    async findRuntime(minVersion, install) {
      const managed = OLLAMA_ASSETS[platformKey()]
        ? runtimeLocation(install).destination.path
        : undefined;
      for (const executable of [bin.executableOnPath("ollama"), managed]) {
        if (!executable) continue;
        const version = await runtimeVersion(executable);
        if (version && bin.isVersionAtLeast(version, minVersion)) return executable;
      }
      return undefined;
    },

    runtimeDownloadBytes(install) {
      return install?.source ? undefined : OLLAMA_ASSETS[platformKey()]?.bytes;
    },

    async installRuntime(install, onProgress) {
      const { asset, version, destination } = runtimeLocation(install);
      if (!install?.source && version !== OLLAMA_VERSION) {
        throw new Error(`Ollama ${version} is not the pinned release; provide install.source`);
      }
      const installed = await bin.ensure(
        "ollama",
        install?.source ?? {
          url: `https://github.com/ollama/ollama/releases/download/v${version}/${asset.file}`,
          sha256: asset.sha256,
        },
        {
          destination,
          package: { entrypoint: asset.entrypoint, requiredPaths: asset.requiredPaths },
          minVersion: version,
          versionParser: parseOllamaVersion,
          ...(onProgress ? { onProgress } : {}),
        },
      );
      return installed.path;
    },

    startServer(executable, env) {
      return supervisor.superviseProcessForever({
        name: "ollama",
        logger,
        start: () => {
          const child = exec.spawn(executable, ["serve"], {
            env,
            stdin: "ignore",
            stdout: "ignore",
            stderr: "ignore",
          });
          // The supervisor kills the child on exit; it must not delay that exit.
          child.unref();
          return child;
        },
      });
    },

    setTimer(run, delayMs) {
      const timer = setTimeout(run, delayMs);
      timer.unref?.();
      return () => clearTimeout(timer);
    },
  };
}
