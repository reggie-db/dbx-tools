/**
 * Build one deck in this process with the Deck Builder agent and write it out.
 *
 * @module
 */

import { copyFile, mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";
import { createWorkspaceClient, MASTRA_AUTH_MODE_KEY, MASTRA_USER_KEY } from "@dbx-tools/appkit";
import { createLocalGeneratorPlugin, readBrandEntry } from "@dbx-tools/appkit-generator";
import { buildAgents, MASTRA_APPLICATION_USER_KEY } from "@dbx-tools/appkit-mastra";
import { errorMessage, log } from "@dbx-tools/shared-core";
import { SLIDES_USER_HEADER } from "@dbx-tools/shared-slides";
import { start } from "@dbx-tools/slides";
import { Mastra } from "@mastra/core/mastra";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";

import { deckBuilder } from "../deck-builder.ts";
import { SlidesPlugin } from "../plugin.ts";
import type { DeckBuildOptions } from "./options.ts";

const USER = "local";
const TEXT_EXTENSIONS = new Set([".md", ".txt", ".csv", ".json"]);
const MEDIA: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
};

/** One deck the run created or changed. */
export interface BuiltDeck {
  id: string;
  slides: number;
  /** Contact sheet of every slide. */
  overview: string;
  images: string[];
  exports: string[];
  /** Blocking lint findings left in the deck. */
  findings: string[];
}

/** What one build produced. */
export interface DeckBuildResult {
  root: string;
  decks: BuiltDeck[];
  /** The agent's closing summary. */
  reply: string;
  /** Saved brand file, to pass as `brand` next time. */
  brand?: string;
}

/** Observers for one build. */
export interface DeckBuildCallbacks {
  onProgress?: (message: string) => void;
  signal?: AbortSignal;
}

async function attachment(path: string) {
  const extension = extname(path).toLowerCase();
  const mimeType = MEDIA[extension];
  const name = basename(path);
  if (mimeType) {
    return {
      type: "file" as const,
      data: (await readFile(path)).toString("base64"),
      mimeType,
      filename: name,
    };
  }
  if (!TEXT_EXTENSIONS.has(extension)) {
    throw new Error(`Cannot attach ${name}: use an image, a PDF or a text file.`);
  }
  return { type: "text" as const, text: `Attached file ${name}:\n${await readFile(path, "utf8")}` };
}

/** Build a deck from a request, then write its images, document and exports. */
export async function buildDeck(
  request: string,
  options: DeckBuildOptions,
  callbacks: DeckBuildCallbacks = {},
): Promise<DeckBuildResult> {
  const root = options.output
    ? resolve(options.output)
    : await mkdtemp(join(tmpdir(), "dbx-tools-deck-"));
  await mkdir(root, { recursive: true });
  const content = [
    { type: "text" as const, text: request },
    ...(await Promise.all(options.file.map(attachment))),
  ];
  const report = callbacks.onProgress ?? (() => undefined);
  const workspaceClient = await createWorkspaceClient({
    ...(options.profile ? { profile: options.profile } : {}),
  });
  const known = options.brand ? [await readBrandEntry(options.brand)] : [];
  const generator = await createLocalGeneratorPlugin({ workspaceClient, brands: known });

  report(options.slidesUrl ? "Connecting to the slides server" : "Starting the slides server");
  const runtime = options.slidesUrl
    ? { url: new URL(options.slidesUrl), close: async () => {} }
    : await start({
        options: { port: 0, fileStorageDir: join(root, "storage") },
        ...(callbacks.signal ? { signal: callbacks.signal } : {}),
      });
  try {
    const slides = new SlidesPlugin({ serviceUrl: runtime.url, agentTools: true });
    const plugins = new Map<string, unknown>([
      ["slides", slides],
      ["generator", generator],
    ]);
    const context = { getPlugins: () => plugins };
    for (const plugin of plugins.values()) Object.assign(plugin as object, { context });

    const built = await buildAgents({
      config: {
        modelWorkspaceClient: workspaceClient,
        codeMode: "auto",
        agentMaxStepsCheck: false,
        workspaceSkills: false,
        genieOne: false,
        agents: {
          deck_builder: deckBuilder(options.model ? { model: options.model } : {}),
        },
      },
      context,
      log: log.logger("slides/build"),
    });
    try {
      const action = async <T>(name: string, body: object, deckId?: string): Promise<T> => {
        const url = new URL(`api/actions/${name}`, runtime.url);
        if (deckId) url.searchParams.set("deck", deckId);
        const response = await fetch(url, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            origin: runtime.url.origin,
            [SLIDES_USER_HEADER]: USER,
          },
          body: JSON.stringify(body),
        });
        if (!response.ok) throw new Error(`${name} failed: ${await response.text()}`);
        return (await response.json()) as T;
      };
      const listDecks = () => action<{ id: string }[]>("deck.list", {});
      const before = new Map((await listDecks()).map((deck) => [deck.id, JSON.stringify(deck)]));

      // Registered like the app registers it, so the run takes the same durable path.
      const mastra = new Mastra({
        agents: built.agents,
        storage: new InMemoryStore(),
        logger: false,
      });
      const requestContext = new RequestContext();
      requestContext.set(MASTRA_APPLICATION_USER_KEY, USER);
      requestContext.set(MASTRA_RESOURCE_ID_KEY, USER);
      requestContext.set(MASTRA_AUTH_MODE_KEY, "obo");
      requestContext.set(MASTRA_USER_KEY, {
        id: USER,
        executionContext: {
          client: workspaceClient,
          principal: { type: "user", userId: USER },
          workspaceId: Promise.resolve("0"),
        },
      });

      const started = Date.now();
      const elapsed = () => `${Math.round((Date.now() - started) / 1000)}s`;
      let reply = "";
      const transcript: unknown[] = [];
      const stream = await mastra
        .getAgent("deck_builder")
        .stream([{ role: "user", content }] as never, {
          requestContext,
          ...(callbacks.signal ? { abortSignal: callbacks.signal } : {}),
        });
      for await (const chunk of stream.fullStream) {
        if (chunk.type === "text-delta") reply += chunk.payload.text;
        if (chunk.type === "tool-call" || chunk.type === "tool-result") {
          transcript.push({ type: chunk.type, ...chunk.payload });
        }
        if (chunk.type === "tool-call") report(`${elapsed()} ${chunk.payload.toolName}`);
        if (chunk.type === "error") {
          report(`${elapsed()} error: ${errorMessage(chunk.payload.error).slice(0, 600)}`);
        }
        if (chunk.type === "is-task-complete") {
          report(`${elapsed()} check: ${chunk.payload.passed ? "passed" : chunk.payload.reason}`);
        }
        if (chunk.type === "tripwire") report(`${elapsed()} stopped: ${chunk.payload.reason}`);
      }
      await writeFile(join(root, "transcript.json"), JSON.stringify(transcript, null, 2));

      const touched = (await listDecks()).filter(
        (deck) => before.get(deck.id) !== JSON.stringify(deck),
      );
      const replyId = /Deck ID[*`]*:[*`\s]*([a-z0-9][a-z0-9-]*)/i.exec(reply)?.[1];
      const targets = touched.length > 0 ? touched : replyId ? [{ id: replyId }] : [];
      if (targets.length === 0) throw new Error(`The deck was not built. ${reply}`.trim());

      const decks: BuiltDeck[] = [];
      for (const { id } of targets) {
        report(`Writing ${id}`);
        const response = await fetch(new URL(`api/document?deck=${id}`, runtime.url), {
          headers: { [SLIDES_USER_HEADER]: USER },
        });
        const document = (await response.json()) as {
          deck: { sections: { slideIds: string[] }[] };
        };
        const slideIds = document.deck.sections.flatMap((section) => section.slideIds);
        await writeFile(join(root, `${id}.json`), JSON.stringify(document, null, 2));
        const rendered = await action<{ images: string[] }>(
          "render.slide",
          { slideIds, themes: ["light"], format: "png" },
          id,
        );
        const images = await Promise.all(
          rendered.images.map(async (image, index) => {
            const target = join(root, `${id}-${index + 1}.png`);
            await copyFile(image, target);
            return target;
          }),
        );
        const { sheets } = await action<{ sheets: { image: string }[] }>(
          "render.sheet",
          { slideIds, themes: ["light"], cols: 3, thumb: 800 },
          id,
        );
        const overview = join(root, `${id}-sheet.png`);
        if (sheets[0]) await copyFile(sheets[0].image, overview);
        const exports: string[] = [];
        for (const format of options.export) {
          report(`Exporting ${id} as ${format}`);
          const { files } = await action<{ files: { path: string }[] }>(
            "export.run",
            {
              format,
              theme: ["light"],
              ...(format === "pptx" ? { mode: "native", embedFonts: true } : {}),
            },
            id,
          );
          for (const { path } of files) {
            const target = join(root, basename(path));
            await copyFile(path, target);
            exports.push(target);
          }
        }
        const findings = await action<{ severity: number; rule: string; slideId?: string }[]>(
          "lint.run",
          { slideIds: "all", layers: "static" },
          id,
        );
        decks.push({
          id,
          slides: slideIds.length,
          overview,
          images,
          exports,
          findings: findings
            .filter(({ severity, rule }) => severity === 3 || rule === "copy/empty-placeholder")
            .map(({ rule, slideId }) => (slideId ? `${rule}: ${slideId}` : rule)),
        });
      }

      // A researched brand is worth keeping: the next build can reuse it.
      const researched = generator.brands.find((entry) => !known.includes(entry));
      const brand = researched ? join(root, "brand.json") : undefined;
      if (brand) await writeFile(brand, JSON.stringify(researched, null, 2));
      return { root, decks, reply, ...(brand ? { brand } : {}) };
    } finally {
      await built.disconnectMcpClients?.();
    }
  } finally {
    await runtime.close();
  }
}
