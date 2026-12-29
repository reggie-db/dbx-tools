/**
 * Run the deck builder locally and write the finished slides as images.
 *
 *   bun server/build-deck.ts --profile <name> --prompt "..." [--file path]...
 *     [--brand brand.json] [--model <endpoint>] [--out <dir>] [--delegate]
 *     [--slides-url <url>]
 *
 * `--slides-url` uses a slides server that is already running, such as an unreleased one.
 * `--delegate` sends the request through a chat agent that hands it to the builder.
 */
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { createWorkspaceClient, MASTRA_AUTH_MODE_KEY, MASTRA_USER_KEY } from "@dbx-tools/appkit";
import { GeneratorPlugin } from "@dbx-tools/appkit-generator";
import { buildAgents, MASTRA_APPLICATION_USER_KEY } from "@dbx-tools/appkit-mastra";
import { createWebSearchRuntime, runWebFontFetch } from "@dbx-tools/appkit-web-search";
import { deckBuilder, SlidesPlugin } from "@dbx-tools/appkit-slides";
import { errorMessage, log } from "@dbx-tools/shared-core";
import { SLIDES_USER_HEADER } from "@dbx-tools/shared-slides";
import { start } from "@dbx-tools/slides";
import { Mastra } from "@mastra/core/mastra";
import { MASTRA_RESOURCE_ID_KEY, RequestContext } from "@mastra/core/request-context";
import { InMemoryStore } from "@mastra/core/storage";

const { values: args } = parseArgs({
  options: {
    profile: { type: "string" },
    prompt: { type: "string" },
    file: { type: "string", multiple: true, default: [] },
    brand: { type: "string" },
    model: { type: "string" },
    out: { type: "string", default: ".tmp/deck" },
    delegate: { type: "boolean", default: false },
    "slides-url": { type: "string" },
  },
});
if (!args.profile || !args.prompt) throw new Error("--profile and --prompt are required.");

const out = resolve(args.out);
await mkdir(out, { recursive: true });
const user = "local";
const textExtensions = new Set([".md", ".txt", ".csv", ".json"]);
const media: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".pdf": "application/pdf",
};
const content = [
  { type: "text" as const, text: args.prompt },
  ...(await Promise.all(
    args.file.map(async (path) => {
      const extension = extname(path).toLowerCase();
      const mimeType = media[extension];
      const name = basename(path);
      if (!mimeType && !textExtensions.has(extension)) {
        throw new Error(`Cannot attach ${name}: use an image, a PDF or a text file.`);
      }
      return mimeType
        ? {
            type: "file" as const,
            data: (await readFile(path)).toString("base64"),
            mimeType,
            filename: name,
          }
        : {
            type: "text" as const,
            text: `Attached file ${name}:\n${await readFile(path, "utf8")}`,
          };
    }),
  )),
];

const slidesUrl = args["slides-url"];
const runtime = slidesUrl
  ? { url: new URL(slidesUrl), close: async () => {} }
  : await start({ options: { port: 0, fileStorageDir: join(out, "storage") } });
const client = await createWorkspaceClient({ profile: args.profile });
const slides = new SlidesPlugin({ serviceUrl: runtime.url, agentTools: true });
const plugins = new Map<string, unknown>([["slides", slides]]);
const brands: unknown[] = args.brand ? [JSON.parse(await readFile(args.brand, "utf8"))] : [];
const generator = new GeneratorPlugin({});
Object.assign(generator, { operations: {}, readBrandHistory: async () => brands });
plugins.set("generator", generator);
// A saved brand may only link to its fonts; the generator downloads them through this plugin.
const web = createWebSearchRuntime({});
plugins.set("web-search", {
  exports: () => ({
    fetchFont: (request: Parameters<typeof runWebFontFetch>[0]) => runWebFontFetch(request, web),
  }),
});
const context = { getPlugins: () => plugins };
for (const plugin of plugins.values()) Object.assign(plugin as object, { context });

const built = await buildAgents({
  config: {
    modelWorkspaceClient: client,
    codeMode: "auto",
    agentMaxStepsCheck: false,
    workspaceSkills: false,
    genieOne: false,
    agents: {
      deck_builder: deckBuilder(args.model ? { model: args.model } : {}),
      assistant: {
        model: args.model ?? "databricks-gpt-6-luna",
        instructions:
          "Hand slide deck creation or bulk deck editing requests to the Deck Builder agent, whole. Repeat its reply.",
        agents: ["deck_builder"],
        ambientTools: false,
        workspace: () => undefined,
        codeMode: false,
      },
    },
  },
  context,
  log: log.logger("build-deck"),
});

// Registered like the app registers it, so the run takes the same durable path.
const mastra = new Mastra({ agents: built.agents, storage: new InMemoryStore(), logger: false });

const requestContext = new RequestContext();
requestContext.set(MASTRA_APPLICATION_USER_KEY, user);
requestContext.set(MASTRA_RESOURCE_ID_KEY, user);
requestContext.set(MASTRA_AUTH_MODE_KEY, "obo");
requestContext.set(MASTRA_USER_KEY, {
  id: user,
  executionContext: {
    client,
    principal: { type: "user", userId: user },
    workspaceId: Promise.resolve("0"),
  },
});

const action = async <T>(name: string, body: object, deckId?: string): Promise<T> => {
  const url = new URL(`api/actions/${name}`, runtime.url);
  if (deckId) url.searchParams.set("deck", deckId);
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: runtime.url.origin,
      [SLIDES_USER_HEADER]: user,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${name} failed: ${await response.text()}`);
  return (await response.json()) as T;
};

const listDecks = () =>
  action<{ id: string; revision?: number; updatedAt?: string }[]>("deck.list", {});
const before = new Map((await listDecks()).map((deck) => [deck.id, JSON.stringify(deck)]));

const started = Date.now();
const seconds = () => `${Math.round((Date.now() - started) / 1000)}s`;
let reply = "";
const transcript: unknown[] = [];
let steps = 0;
let largestStep = 0;
let inputTokens = 0;
let cachedTokens = 0;
const stepModels = new Map<string, number>();
try {
  const stream = await mastra
    .getAgent(args.delegate ? "assistant" : "deck_builder")
    .stream([{ role: "user", content }] as never, { requestContext });
  for await (const chunk of stream.fullStream) {
    if (chunk.type === "text-delta") reply += chunk.payload.text;
    if (chunk.type === "step-finish") {
      const usage = chunk.payload.output?.usage;
      steps += 1;
      const servedBy = String(chunk.payload.metadata?.modelId ?? "unknown");
      stepModels.set(servedBy, (stepModels.get(servedBy) ?? 0) + 1);
      inputTokens += usage?.inputTokens ?? 0;
      cachedTokens += usage?.cachedInputTokens ?? 0;
      largestStep = Math.max(largestStep, usage?.inputTokens ?? 0);
    }
    if (chunk.type === "tool-call" || chunk.type === "tool-result") {
      transcript.push({ type: chunk.type, ...chunk.payload });
    }
    if (chunk.type === "tool-call") {
      console.log(
        seconds(),
        chunk.payload.toolName,
        JSON.stringify(chunk.payload.args).slice(0, 160),
      );
    }
    if (chunk.type === "tool-result") {
      const result = JSON.stringify(chunk.payload.result) ?? "";
      if (/"isError":true|"success":false/.test(result)) {
        console.log("  failed", result.slice(0, 500));
      }
    }
    if (chunk.type === "error") {
      console.log(seconds(), "error", errorMessage(chunk.payload.error).slice(0, 600));
    }
    if (chunk.type === "is-task-complete") {
      console.log(seconds(), "check", chunk.payload.passed ? "passed" : chunk.payload.reason);
    }
    if (chunk.type === "tripwire") console.log(seconds(), "stopped", chunk.payload.reason);
  }
  // A delegated run counts only the delegating agent's own steps here.
  console.log(
    `\n${reply}\n\nFinished in ${seconds()}: ${steps} steps, ${inputTokens} input tokens ` +
      `(${cachedTokens} cached), largest step ${largestStep}.\n` +
      `Steps by model: ${[...stepModels].map(([model, count]) => `${model} ${count}`).join(", ")}.`,
  );

  const touched = (await listDecks()).filter(
    (deck) => before.get(deck.id) !== JSON.stringify(deck),
  );
  const replyId = /Deck ID[*`]*:[*`\s]*([a-z0-9][a-z0-9-]*)/i.exec(reply)?.[1];
  const renderList = touched.length > 0 ? touched : replyId ? [{ id: replyId }] : [];
  for (const deck of renderList) {
    const document = await fetch(new URL(`api/document?deck=${deck.id}`, runtime.url), {
      headers: { [SLIDES_USER_HEADER]: user },
    }).then((response) => response.json() as Promise<Record<string, never>>);
    const { sections } = document.deck as unknown as { sections: { slideIds: string[] }[] };
    const slideIds = sections.flatMap((section) => section.slideIds);
    const { images } = await action<{ images: string[] }>(
      "render.slide",
      { slideIds, themes: ["light"], format: "png" },
      deck.id,
    );
    await Promise.all(
      images.map((image, index) => copyFile(image, join(out, `${deck.id}-${index + 1}.png`))),
    );
    await writeFile(join(out, `${deck.id}.json`), JSON.stringify(document, null, 2));
    const { sheets } = await action<{ sheets: { image: string }[] }>(
      "render.sheet",
      { slideIds, themes: ["light"], cols: 3, thumb: 800 },
      deck.id,
    );
    const sheet = join(out, `${deck.id}-sheet.png`);
    if (sheets[0]) await copyFile(sheets[0].image, sheet);
    console.log(`${deck.id}: ${slideIds.length} slides, overview ${sheet}`);
    const findings = await action<{ severity: number; rule: string; slideId: string }[]>(
      "lint.run",
      { slideIds: "all", layers: "static" },
      deck.id,
    );
    for (const { rule, severity, slideId } of findings) {
      if (severity === 3 || rule === "copy/empty-placeholder") console.log(`  ${rule}: ${slideId}`);
    }
  }
} finally {
  await writeFile(join(out, "transcript.json"), JSON.stringify(transcript, null, 2));
  await built.disconnectMcpClients?.();
  await runtime.close();
}
process.exit(0);
