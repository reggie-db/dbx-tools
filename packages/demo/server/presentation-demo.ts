/** Demo composition for the durable presentation store, MCP server, and browser reads. */

import {
  defineManifest,
  getExecutionContext,
  lakebase,
  Plugin,
  toPlugin,
  type IAppRouter,
  type PluginManifest,
} from "@databricks/appkit";
import { asServicePrincipal, requestUserId, require, type HeaderBearing } from "@dbx-tools/appkit";
import { attributedUserId, mastra, type MastraTools } from "@dbx-tools/appkit-mastra";
import {
  PACKAGE_VERSION,
  registerPresentationMCPServer,
  type PresentationOperationServices,
} from "@dbx-tools/appkit-presentation";
import { LocalFileSystem } from "@dbx-tools/fs";
import {
  initializePresentationStore,
  PresentationStore,
  type PresentationRuntime,
} from "@dbx-tools/presentation";
import type { PgPoolLike } from "@dbx-tools/postgres";
import {
  parsePresentationBrand,
  PresentationRevisionSchema,
  resolvePresentationBrand,
} from "@dbx-tools/shared-presentation";
import { PRESENTATION_GUEST_HTML } from "@dbx-tools/ui-presentation/generated";
import { MCPClient } from "@mastra/mcp";
import { randomUUID } from "node:crypto";
import { access, cp, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

import {
  DBX_TOOLS_PRESENTATION,
  DBX_TOOLS_PRESENTATION_ID,
  PRESENTATION_DEMO_BASE_PATH,
  PRESENTATION_DEMO_PLUGIN_NAME,
  PresentationDemoClientConfigSchema,
  presentationPageUrl,
} from "../shared/presentation-demo.ts";

const manifest = {
  name: PRESENTATION_DEMO_PLUGIN_NAME,
  displayName: "Presentation Demo",
  description: "Seeds and serves the embedded dbx.tools presentation.",
  stability: "beta",
  resources: { required: [], optional: [] },
} satisfies PluginManifest<typeof PRESENTATION_DEMO_PLUGIN_NAME>;

const TURBOSLIDE_SERVER_KEY = "turboslide";
const TURBOSLIDE_DECK_FIXTURE = fileURLToPath(
  new URL("../presentation-fixtures/northstar-dbx-tools-brand", import.meta.url),
);
const TURBOSLIDE_DECK_DIRECTORY = resolve(
  ".tmp/presentation-sidecar/northstar-dbx-tools-brand",
);
const TURBOSLIDE_MCP_EXECUTABLE = fileURLToPath(
  import.meta.resolve("@dbx-tools/presentation-engine-server/mcp"),
);

interface TurboslideSidecar {
  readonly executable: string;
  readonly deckDirectory: string;
  readonly cwd: string;
}

function turboslideSidecar(): TurboslideSidecar {
  const projectDirectory = process.env.TURBOSLIDE_PROJECT_DIR;
  const deckDirectory =
    process.env.TURBOSLIDE_DECK_DIR ??
    (projectDirectory
      ? resolve(projectDirectory, "decks", DBX_TOOLS_PRESENTATION_ID)
      : TURBOSLIDE_DECK_DIRECTORY);
  return {
    executable: projectDirectory
      ? resolve(projectDirectory, "apps/cli/bin/turboslide.mjs")
      : TURBOSLIDE_MCP_EXECUTABLE,
    deckDirectory,
    cwd: projectDirectory ?? resolve(deckDirectory, "..", ".."),
  };
}

async function ensureTurboslideDeck(deckDirectory: string): Promise<void> {
  try {
    await access(resolve(deckDirectory, "deck.json"));
  } catch {
    if (process.env.TURBOSLIDE_DECK_DIR || process.env.TURBOSLIDE_PROJECT_DIR) {
      throw new Error(`Turboslide presentation not found at ${deckDirectory}.`);
    }
    await mkdir(resolve(deckDirectory, ".."), { recursive: true });
    await cp(TURBOSLIDE_DECK_FIXTURE, deckDirectory, { recursive: true });
  }
}

/** One presentation sibling plugin plus the MCP tools the root agent consumes. */
export function createPresentationDemoComposition() {
  const tools: MastraTools = {};

  class PresentationDemoPlugin extends Plugin {
    static manifest = defineManifest<typeof PRESENTATION_DEMO_PLUGIN_NAME>(manifest);

    private ensurePresentation:
      | ((scope: string, id: string) => Promise<void>)
      | undefined;
    private store: PresentationStore | undefined;

    override async setup(): Promise<void> {
      const mastraHost = require(this.context, mastra, this).exports();
      const pool: PgPoolLike = {
        connect: () =>
          asServicePrincipal(require(this.context, lakebase, this).exports().pool).connect(),
      };
      const runtime: PresentationRuntime = {
        durability: "durable",
        files: new LocalFileSystem({ root: ".tmp/presentation-demo" }),
        pool,
        namespace: "demo",
        topology: "single-host",
        storageConsistency: "complete-read-after-write",
        workflowStorage: {
          verifyDurable: async () => {
            if (!mastraHost.getMastra()) throw new Error("Mastra workflow storage is not ready.");
          },
        },
        renderers: {
          native: true,
          html: true,
          pptx: true,
          pdf: { available: false, browser: "unavailable" },
        },
        limits: {
          maxDocumentBytes: 2_000_000,
          maxAssetBytes: 20_000_000,
          maxArtifactBytes: 100_000_000,
          maxConcurrentExports: 2,
          overallDeadlineMs: 300_000,
          stageDeadlineMs: 120_000,
          rendererDeadlineMs: 180_000,
          statusRequestDeadlineMs: 10_000,
        },
      };
      const store = new PresentationStore(runtime);
      let initialized: Promise<void> | undefined;
      const ensureInitialized = async (): Promise<void> => {
        initialized ??= initializePresentationStore(runtime)
          .then(() => undefined)
          .catch((error: unknown) => {
            initialized = undefined;
            throw error;
          });
        await initialized;
      };
      const ensurePresentation = async (scope: string, id: string): Promise<void> => {
        await ensureInitialized();
        if (id !== DBX_TOOLS_PRESENTATION_ID || (await store.inspect(scope, id))) return;
        await store.create(scope, randomUUID(), structuredClone(DBX_TOOLS_PRESENTATION));
      };
      const unsupported = async (): Promise<never> => {
        throw new Error("This presentation operation is not enabled in the demo.");
      };
      const services: PresentationOperationServices = {
        previewBrand: ({ brand }) =>
          resolvePresentationBrand(parsePresentationBrand(brand), {
            fonts: [
              { family: "DM Sans", exportEligible: true },
              { family: "DM Mono", exportEligible: true },
            ],
          }),
        applyBrand: unsupported,
        resolveArtifact: async () => undefined,
        startGeneration: unsupported,
        generationStatus: async () => undefined,
        cancelGeneration: unsupported,
        startExport: unsupported,
        exportStatus: async () => undefined,
        cancelExport: unsupported,
      };
      const mcp = registerPresentationMCPServer(mastraHost, {
        version: PACKAGE_VERSION,
        html: PRESENTATION_GUEST_HTML,
        store,
        services,
        prepareOpen: ensurePresentation,
        openHref: ({ id, mode }) => presentationPageUrl(id, mode),
      });
      Object.assign(tools, mcp.tools());
      const sidecar = turboslideSidecar();
      await ensureTurboslideDeck(sidecar.deckDirectory);
      const turboslide = new MCPClient({
        id: "demo-turboslide-presentation",
        servers: {
          [TURBOSLIDE_SERVER_KEY]: {
            command: process.execPath,
            args: [
              sidecar.executable,
              "mcp",
              "--deck",
              sidecar.deckDirectory,
            ],
            cwd: sidecar.cwd,
            protocolVersion: "legacy",
            forwardInstructions: true,
            requireToolApproval: ({ annotations }) => annotations?.readOnlyHint !== true,
          },
        },
      });
      const toolsets = await turboslide.listToolsets();
      Object.assign(tools, toolsets[TURBOSLIDE_SERVER_KEY] ?? {});
      this.store = store;
      this.ensurePresentation = ensurePresentation;
    }

    override clientConfig() {
      return PresentationDemoClientConfigSchema.parse({ basePath: PRESENTATION_DEMO_BASE_PATH });
    }

    override injectRoutes(router: IAppRouter): void {
      this.route(router, {
        name: "presentation",
        method: "get",
        path: "/presentations/:id",
        handler: async (req, res) => {
          const id = Array.isArray(req.params.id) ? req.params.id[0]! : req.params.id;
          const scope = presentationScope(req);
          await this.requireEnsurePresentation()(scope, id);
          const revision = await this.requireStore().inspect(scope, id);
          if (!revision) {
            res.status(404).json({ error: "Presentation not found." });
            return;
          }
          res.json(PresentationRevisionSchema.parse(revision));
        },
      });
    }

    private requireEnsurePresentation(): (scope: string, id: string) => Promise<void> {
      if (!this.ensurePresentation) throw new Error("Presentation demo setup has not completed.");
      return this.ensurePresentation;
    }

    private requireStore(): PresentationStore {
      if (!this.store) throw new Error("Presentation demo setup has not completed.");
      return this.store;
    }
  }

  return {
    plugin: toPlugin(PresentationDemoPlugin)({}),
    tools,
  };
}

/** Match Mastra's request resource identity for browser reads. */
function presentationScope(request: HeaderBearing): string {
  return attributedUserId(getExecutionContext(), requestUserId(request));
}
