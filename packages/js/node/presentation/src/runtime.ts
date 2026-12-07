/** Host-only presentation runtime contracts. */
import type { PgPoolLike } from "@dbx-tools/postgres";
import type { FileSystem } from "@dbx-tools/shared-fs";

/** Export capabilities supplied by the host; the presentation package never installs them. */
export interface PresentationRendererCapabilities {
  /** Native bundles require no external renderer. */
  readonly native: true;
  /** Self-contained HTML requires no external renderer. */
  readonly html: true;
  /** Editable PowerPoint construction is available in this host. */
  readonly pptx: boolean;
  /** PDF rendering requires an already configured host-managed browser. */
  readonly pdf: {
    readonly available: boolean;
    readonly browser: "host-managed" | "unavailable";
  };
}

/** Resources provided by the host rather than discovered from a local checkout. */
export interface PresentationRuntime {
  /** Durable mode is explicit and never inferred from available objects. */
  readonly durability: "durable";
  /** Rooted, caller-authorized content storage. */
  readonly files: FileSystem;
  /** Shared transactional coordinator for durable writes. */
  readonly pool: PgPoolLike;
  /** Stable namespace shared by all writer instances. */
  readonly namespace: string;
  /** All writers for this namespace must use this pool and the same shared filesystem. */
  readonly topology: "single-host" | "shared-multi-host";
  /** The host has verified complete writes and read-after-write visibility for this adapter. */
  readonly storageConsistency: "complete-read-after-write";
  /** Host verifies its registered Mastra workflow store before accepting writes. */
  readonly workflowStorage: { readonly verifyDurable: () => Promise<void> };
  /** Format capabilities configured by the host before registration. */
  readonly renderers: PresentationRendererCapabilities;
  /** Optional deterministic clock for tests; production defaults to the system clock. */
  readonly clock?: { readonly now: () => Date };
  /** Finite, host-selected execution limits; renderers may have smaller stage limits. */
  readonly limits: PresentationLimits;
}

/** Explicit non-durable test or demo configuration; it is not accepted by the durable store. */
export interface PresentationVolatileConfig {
  readonly durability: "volatile";
  readonly files: FileSystem;
  readonly namespace: string;
  readonly renderers: PresentationRendererCapabilities;
  readonly limits: PresentationLimits;
}

/** Host configuration distinguishes durable operation from lost-on-restart test/demo mode. */
export type PresentationHostConfig = PresentationRuntime | PresentationVolatileConfig;

/** Host-controlled resource ceilings, not client-supplied operation fields. */
export interface PresentationLimits {
  readonly maxDocumentBytes: number;
  readonly maxAssetBytes: number;
  readonly maxArtifactBytes: number;
  readonly maxConcurrentExports: number;
  readonly overallDeadlineMs: number;
  readonly stageDeadlineMs: number;
  readonly rendererDeadlineMs: number;
  readonly statusRequestDeadlineMs: number;
}

const LIMIT_KEYS = [
  "maxDocumentBytes",
  "maxAssetBytes",
  "maxArtifactBytes",
  "maxConcurrentExports",
  "overallDeadlineMs",
  "stageDeadlineMs",
  "rendererDeadlineMs",
  "statusRequestDeadlineMs",
] as const;

function validateCommonPresentationConfig(config: PresentationHostConfig): void {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(config.namespace)) {
    throw new TypeError("Presentation namespace must be a nonempty stable identifier.");
  }
  if (
    !config.files ||
    config.files.readOnly ||
    typeof config.files.readFile !== "function" ||
    typeof config.files.writeFile !== "function"
  ) {
    throw new TypeError("Presentations require an authorized writable filesystem.");
  }
  const renderers = config.renderers;
  if (
    !renderers ||
    renderers.native !== true ||
    renderers.html !== true ||
    typeof renderers.pptx !== "boolean" ||
    typeof renderers.pdf?.available !== "boolean" ||
    (renderers.pdf.browser !== "host-managed" && renderers.pdf.browser !== "unavailable")
  ) {
    throw new TypeError("Presentation renderer capabilities must be declared.");
  }
  if (renderers.pdf.available && renderers.pdf.browser !== "host-managed") {
    throw new TypeError("PDF capability requires a configured host-managed browser.");
  }
  const limits = config.limits;
  if (
    !limits ||
    LIMIT_KEYS.some((name) => !Number.isSafeInteger(limits[name]) || limits[name] <= 0)
  ) {
    throw new TypeError(
      "Presentation resource limits and deadlines must be positive finite integers.",
    );
  }
  if (
    limits.stageDeadlineMs > limits.overallDeadlineMs ||
    limits.rendererDeadlineMs > limits.overallDeadlineMs
  ) {
    throw new TypeError(
      "Presentation stage and renderer deadlines cannot exceed the overall deadline.",
    );
  }
}

/** Validate either explicit host mode without treating volatile storage as durable. */
export function validatePresentationHostConfig(config: PresentationHostConfig): void {
  validateCommonPresentationConfig(config);
  if (
    config.durability === "volatile" &&
    ("pool" in config ||
      "workflowStorage" in config ||
      "topology" in config ||
      "storageConsistency" in config)
  ) {
    throw new TypeError("Volatile presentation mode cannot claim durable coordination.");
  }
}

/** Refuse to advertise a durable store without explicit host topology and capabilities. */
export function validatePresentationRuntime(runtime: PresentationRuntime): void {
  validatePresentationHostConfig(runtime);
  if (runtime.durability !== "durable") {
    throw new TypeError("The durable presentation store does not accept volatile mode.");
  }
  if (!runtime.pool || typeof runtime.pool.connect !== "function") {
    throw new TypeError("Durable presentations require a Postgres pool.");
  }
  if (runtime.topology !== "single-host" && runtime.topology !== "shared-multi-host") {
    throw new TypeError("Presentation writer topology must be declared.");
  }
  if (runtime.storageConsistency !== "complete-read-after-write") {
    throw new TypeError(
      "Presentation filesystem must guarantee complete writes and read-after-write visibility.",
    );
  }
  if (typeof runtime.workflowStorage?.verifyDurable !== "function") {
    throw new TypeError("Durable presentations require host Mastra workflow storage.");
  }
}
