import { describe, expect, test } from "bun:test";

import { enoughDisk, fits, type ModelCheckContext } from "../src/checks.ts";
import { assessFit } from "../src/model-fit.ts";
import { localModelName, registryManifestUrl } from "../src/model-name.ts";
import { parseEstimate, parseOllamaVersion } from "../src/ollama-host.ts";
import { LocalModelOptionsSchema } from "../src/options.ts";
import { GIB, HARDWARE } from "./fake-ollama.ts";

describe("model names", () => {
  test("adds the implicit tag and refuses cloud models", () => {
    expect(localModelName(" qwen ")).toBe("qwen:latest");
    expect(localModelName("hf.co/org/repo:Q4")).toBe("hf.co/org/repo:Q4");
    expect(() => localModelName("kimi:cloud")).toThrow("cloud models");
  });

  test("builds registry manifest URLs", () => {
    expect(registryManifestUrl("qwen:4b")).toBe(
      "https://registry.ollama.ai/v2/library/qwen/manifests/4b",
    );
    expect(registryManifestUrl("org/model")).toBe(
      "https://registry.ollama.ai/v2/org/model/manifests/latest",
    );
    expect(registryManifestUrl("hf.co/org/repo:Q4")).toBe("https://hf.co/v2/org/repo/manifests/Q4");
  });
});

describe("fit", () => {
  const memory = (gpu: number, host = 0) => ({ gpuBytes: gpu * GIB, hostBytes: host * GIB });
  const discrete = {
    ...HARDWARE,
    unifiedMemory: false,
    gpus: [{ vendor: "NVIDIA", model: "test", vramBytes: 8 * GIB }],
  };

  test("uses a share of unified memory", () => {
    expect(assessFit(memory(20), HARDWARE).verdict).toBe("gpu");
    expect(assessFit(memory(30), HARDWARE).verdict).toBe("too-large");
  });

  test("falls back to system memory beside a discrete GPU", () => {
    expect(assessFit(memory(6), discrete).verdict).toBe("gpu");
    expect(assessFit(memory(12, 1), discrete).verdict).toBe("cpu");
    expect(assessFit(memory(40), discrete).verdict).toBe("too-large");
    expect(assessFit(undefined, discrete).verdict).toBe("unknown");
  });
});

describe("checks", () => {
  const context = (overrides: Partial<ModelCheckContext> = {}) => {
    const reasons: string[] = [];
    return {
      reasons,
      model: "qwen:latest",
      ollamaInstalled: async () => false,
      hardware: async () => HARDWARE,
      disk: async () => ({ path: "/models", freeBytes: 10 * GIB, reserveBytes: 2 * GIB }),
      downloadBytes: async () => 4 * GIB,
      fit: async () => ({ verdict: "unknown", budgetBytes: GIB }) as const,
      reject: (reason: string): false => {
        reasons.push(reason);
        return false;
      },
      ...overrides,
    };
  };

  test("enoughDisk keeps the reserve free", async () => {
    expect(await enoughDisk()(context())).toBe(true);
    const full = context();
    expect(await enoughDisk(8 * GIB)(full)).toBe(false);
    expect(full.reasons[0]).toContain("/models");
  });

  test("fits passes an unknown estimate", async () => {
    expect(await fits(context())).toBe(true);
  });
});

describe("runtime output", () => {
  test("reads the client version", () => {
    expect(
      parseOllamaVersion({
        stdout: "Warning: could not connect\n",
        stderr: "Warning: client version is 0.40.26\n",
      }),
    ).toBe("0.40.26");
  });

  test("reads estimate bytes and ignores error text", () => {
    const output = JSON.stringify({
      estimate: { items: [{ ram: { nonuma: 5 }, vrams: [{ nonuma: 7 }, { nonuma: 3 }] }] },
    });
    expect(parseEstimate(output)).toEqual({ gpuBytes: 10, hostBytes: 5 });
    expect(parseEstimate("failed to parse")).toBeUndefined();
  });
});

describe("options", () => {
  const listen = (value: string) => LocalModelOptionsSchema.parse({ listen: value }).listen;

  test("accepts the OLLAMA_HOST forms", () => {
    expect(LocalModelOptionsSchema.parse({}).listen).toEqual({
      scheme: "tcp",
      host: "127.0.0.1",
      port: 11_434,
    });
    expect(listen("0.0.0.0")).toMatchObject({ host: "0.0.0.0", port: 11_434 });
    expect(listen(":11500")).toMatchObject({ host: "127.0.0.1", port: 11_500 });
    expect(listen("http://gpu-box:8080/")).toMatchObject({ host: "gpu-box", port: 8080 });
    expect(listen("http://gpu-box")).toMatchObject({ port: 80 });
    expect(() => listen("https://gpu-box")).toThrow();
  });
});
