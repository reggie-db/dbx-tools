import { mkdtemp, readFile, readdir, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { spawn } from "@dbx-tools/core";
import {
  PresentationReferenceSchema,
  SavedPresentationsSchema,
  type PresentationFileFormat,
  type SavedPresentation,
} from "@dbx-tools/shared-presentation";
import { ensurePresentationEngine } from "./engine.ts";

/** Native Turboslide executable and the saved-deck collection it operates on. */
export interface PresentationFileSource {
  /** Optional native CLI override; otherwise the pinned dbx-slides release is resolved lazily. */
  readonly executable?: string;
  /** Optional native editor-server override for development; otherwise use the pinned release. */
  readonly editorExecutable?: string;
  /** Existing default deck within the saved-deck collection. */
  readonly deckDirectory: string;
  /** Host-selected working directory for native processes. */
  readonly cwd: string;
  /** Optional host-managed Chromium executable for native PDF export. */
  readonly chromeExecutable?: string;
  /** Optional home directory containing the shared versioned engine cache. */
  readonly engineHomeDirectory?: string;
  /** Finite subprocess timeout in milliseconds; defaults to three minutes. */
  readonly timeoutMs?: number;
}

/** Read the native catalog and build files with the same CLI used by the MCP connection. */
export function createPresentationFiles(source: PresentationFileSource) {
  const timeout = source.timeoutMs ?? 180_000;
  if (!Number.isSafeInteger(timeout) || timeout <= 0) {
    throw new Error("Presentation subprocess timeout must be a positive finite integer.");
  }
  const decksDirectory = dirname(source.deckDirectory);
  const env = {
    ...process.env,
    ...(source.chromeExecutable ? { TURBOSLIDE_CHROME: source.chromeExecutable } : {}),
  };
  let executable: Promise<string> | undefined;
  const resolveExecutable = () =>
    (executable ??= source.executable
      ? Promise.resolve(source.executable)
      : ensurePresentationEngine({ homeDirectory: source.engineHomeDirectory }).then(
          ({ path }) => path,
        ));
  const run = async (args: string[], signal?: AbortSignal) =>
    spawn(await resolveExecutable(), [...args, "--json"], {
      cwd: source.cwd,
      stdin: "ignore",
      stdout: "capture",
      stderr: "capture",
      check: true,
      timeout,
      signal,
      env,
    });
  const list = async (signal?: AbortSignal): Promise<SavedPresentation[]> => {
    const result = await run(["deck", "list", "--decks", decksDirectory], signal);
    return SavedPresentationsSchema.parse(JSON.parse(result.stdout));
  };
  const find = async (id: string, signal?: AbortSignal): Promise<SavedPresentation | undefined> => {
    const parsed = PresentationReferenceSchema.shape.id.safeParse(id);
    if (!parsed.success) return undefined;
    const saved = (await list(signal)).find((entry) => entry.id === id);
    if (!saved) return undefined;
    const root = await realpath(decksDirectory);
    const directory = await realpath(resolve(decksDirectory, saved.id));
    if (!directory.startsWith(`${root}${sep}`)) return undefined;
    return saved;
  };
  const render = async (
    saved: SavedPresentation,
    format: PresentationFileFormat,
    signal?: AbortSignal,
  ) => {
    signal?.throwIfAborted();
    PresentationReferenceSchema.shape.id.parse(saved.id);
    const root = await realpath(decksDirectory);
    const deck = await realpath(resolve(decksDirectory, saved.id));
    if (!deck.startsWith(`${root}${sep}`)) {
      throw new Error("Saved presentation is outside its collection.");
    }
    const directory = await mkdtemp(join(tmpdir(), "dbx-presentation-file-"));
    try {
      if (format === "html") {
        const output = join(directory, "presentation.html");
        await run(["build", "--deck", deck, "--out", output], signal);
        return await readFile(output);
      }
      await run(["export", "pdf", "--deck", deck, "--out", directory], signal);
      const pdfs = (await readdir(directory)).filter((file) => file.endsWith(".pdf"));
      if (pdfs.length !== 1) throw new Error("The presentation export did not produce one PDF.");
      return await readFile(join(directory, pdfs[0]!));
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  };
  return { list, find, render };
}
