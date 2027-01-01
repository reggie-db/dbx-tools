/**
 * Whether a model's estimated memory fits the memory this machine can give it.
 *
 * @module
 */

/** Share of unified memory a model may occupy beside the operating system. */
const UNIFIED_MEMORY_SHARE = 0.7;
const GIB = 1024 ** 3;

/** One detected accelerator. */
export interface Gpu {
  readonly vendor: string;
  readonly model: string;
  /** Dedicated memory. Absent when the GPU shares system memory. */
  readonly vramBytes?: number;
}

/** Memory and accelerators of this machine. */
export interface Hardware {
  readonly platform: NodeJS.Platform;
  readonly arch: string;
  readonly ramBytes: number;
  readonly availableRamBytes: number;
  /** CPU and GPU share one memory pool, as on Apple silicon. */
  readonly unifiedMemory: boolean;
  readonly gpus: readonly Gpu[];
}

/** Estimated memory use of one loaded model. */
export interface ModelMemory {
  /** Accelerator memory with every layer offloaded. */
  readonly gpuBytes: number;
  /** Host memory used beside it. */
  readonly hostBytes: number;
}

/** Where a model would run, or why it cannot. */
export interface ModelFit {
  readonly verdict: "gpu" | "cpu" | "too-large" | "unknown";
  readonly requiredBytes?: number;
  readonly budgetBytes: number;
}

/** Compare an estimate with the unified, dedicated or system memory budget. */
export function assessFit(memory: ModelMemory | undefined, hardware: Hardware): ModelFit {
  const vram = hardware.gpus.reduce((total, gpu) => total + (gpu.vramBytes ?? 0), 0);
  const gpuBudget = hardware.unifiedMemory ? hardware.ramBytes * UNIFIED_MEMORY_SHARE : vram;
  const budgetBytes = gpuBudget > 0 ? gpuBudget : hardware.availableRamBytes;
  if (!memory) return { verdict: "unknown", budgetBytes };
  if (gpuBudget > 0 && memory.gpuBytes <= gpuBudget) {
    return { verdict: "gpu", requiredBytes: memory.gpuBytes, budgetBytes };
  }
  const total = memory.gpuBytes + memory.hostBytes;
  if (!hardware.unifiedMemory && total <= hardware.availableRamBytes) {
    return { verdict: "cpu", requiredBytes: total, budgetBytes: hardware.availableRamBytes };
  }
  return {
    verdict: "too-large",
    requiredBytes: gpuBudget > 0 ? memory.gpuBytes : total,
    budgetBytes,
  };
}

/** Bytes as binary gigabytes for messages. */
export function formatGib(bytes: number): string {
  return `${(bytes / GIB).toFixed(1)} GiB`;
}
