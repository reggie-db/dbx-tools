/** Managed or external dbx-slides editor server lifecycle. */
import type { ChildProcessResult } from "@dbx-tools/core";
import { spawn } from "@dbx-tools/core";
import type { PresentationFileSource } from "@dbx-tools/presentation";
import { ensurePresentationEngine } from "@dbx-tools/presentation";
import {
  PRESENTATION_NATIVE_PROTOCOL_VERSION,
  PRESENTATION_NATIVE_ROUTES,
  PresentationNativeHealthSchema,
} from "@dbx-tools/shared-presentation";
import { z } from "zod";

const READY_TIMEOUT_MS = 15_000;

const PresentationNativeReadySchema = z
  .object({
    event: z.literal("ready").describe("Managed sidecar readiness event."),
    protocolVersion: z
      .literal(PRESENTATION_NATIVE_PROTOCOL_VERSION)
      .describe("Native embed protocol version."),
    url: z.url().describe("Loopback URL of the managed native server."),
    port: z.number().int().min(1).max(65_535).describe("Managed native server port."),
    identityMode: z.literal("proxy").describe("Trusted forwarded-identity mode."),
  })
  .strip()
  .describe("Managed dbx-slides editor readiness record.");

/** Running native editor server used by one presentation plugin instance. */
export interface PresentationNativeServer {
  readonly url: URL;
  readonly managed: boolean;
  close(): Promise<void>;
}

/** Inputs required to attach or start the native editor server. */
export interface PresentationNativeServerOptions {
  readonly externalUrl?: URL;
  readonly storageRoot: string;
  readonly seedDirectory: string;
  readonly source: PresentationFileSource;
}

/** Attach to a compatible external server or start one owned managed sidecar. */
export async function startPresentationNativeServer(
  options: PresentationNativeServerOptions,
): Promise<PresentationNativeServer> {
  if (options.externalUrl) {
    await requireHealthyServer(options.externalUrl);
    return { url: options.externalUrl, managed: false, close: async () => undefined };
  }
  const command =
    options.source.editorExecutable ??
    (
      await ensurePresentationEngine({
        homeDirectory: options.source.engineHomeDirectory,
      })
    ).editorPath;
  let resolveReady!: (url: URL) => void;
  let rejectReady!: (error: unknown) => void;
  const ready = new Promise<URL>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  let child: ChildProcessResult | undefined;
  const timeout = setTimeout(
    () => rejectReady(new Error("dbx-slides editor did not become ready.")),
    READY_TIMEOUT_MS,
  );
  timeout.unref?.();
  child = spawn(
    command,
    [
      "--decks",
      options.storageRoot,
      "--port",
      "0",
      "--trust-proxy-identity",
      "--seed-deck",
      options.seedDirectory,
    ],
    {
      cwd: options.source.cwd,
      stdin: "ignore",
      stdout: {
        capture: true,
        onLine: (line) => {
          if (!line.startsWith("{")) return;
          const parsed = PresentationNativeReadySchema.safeParse(parseJson(line));
          if (parsed.success) resolveReady(new URL(parsed.data.url));
        },
      },
      stderr: "capture",
      check: false,
      ...(options.source.chromeExecutable
        ? { env: { ...process.env, TURBOSLIDE_CHROME: options.source.chromeExecutable } }
        : {}),
    },
  );
  void child.then(
    (result) => {
      if (result.exitCode !== 0) {
        rejectReady(
          new Error(
            `dbx-slides editor exited before readiness (${result.exitCode}): ${result.stderr}`,
          ),
        );
      } else {
        rejectReady(new Error("dbx-slides editor exited before readiness."));
      }
    },
    (error) => rejectReady(error),
  );
  try {
    const url = await ready;
    clearTimeout(timeout);
    await requireHealthyServer(url);
    return {
      url,
      managed: true,
      close: async () => child?.shutdown(),
    };
  } catch (error) {
    clearTimeout(timeout);
    await child.shutdown();
    throw error;
  }
}

async function requireHealthyServer(url: URL): Promise<void> {
  const response = await fetch(new URL(PRESENTATION_NATIVE_ROUTES.health, url), {
    signal: AbortSignal.timeout(READY_TIMEOUT_MS),
  });
  if (!response.ok) {
    throw new Error(`dbx-slides editor health check failed with ${response.status}.`);
  }
  PresentationNativeHealthSchema.parse(await response.json());
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}
