import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import {
  PortrConfigSchema,
  PortrOptionsSchema,
  normalizePortrOutput,
  portrAssetName,
  probePortrPublicUrl,
  resolvePortrConfig,
  writePortrConfig,
} from "../src/portr.ts";

describe("resolvePortrConfig", () => {
  it("derives resolved endpoint fields without retaining the input-only domain", () => {
    assert.equal(PortrOptionsSchema.safeParse({ port: 8000 }).success, true);
    assert.equal(PortrConfigSchema.safeParse({ port: 8000 }).success, false);
    const resolved = resolvePortrConfig({
      publicDomain: "demo.example.com",
      token: "secret",
      port: 8000,
    });
    assert.deepEqual(PortrConfigSchema.parse(resolved), resolved);
    assert.equal(PortrConfigSchema.safeParse({ ...resolved, token: undefined }).success, false);
    assert.equal(
      PortrConfigSchema.safeParse({ ...resolved, publicDomain: "demo.example.com" }).success,
      false,
    );
  });

  it("uses port 4444 by default and accepts a port 443 SSH endpoint", () => {
    assert.deepEqual(
      resolvePortrConfig({
        publicDomain: "demo.apps.dbx.tools",
        token: "secret",
        port: 8000,
      }),
      {
        subdomain: "demo",
        server: "apps.dbx.tools",
        sshUrl: "apps.dbx.tools:4444",
        token: "secret",
        port: 8000,
      },
    );
    assert.equal(
      resolvePortrConfig({
        publicDomain: "demo.apps.dbx.tools",
        sshUrl: "portr-ssh.apps.dbx.tools:443",
        token: "secret",
        port: 8000,
      })?.sshUrl,
      "portr-ssh.apps.dbx.tools:443",
    );
  });
});

describe("writePortrConfig", () => {
  it("writes the resolved SSH endpoint", async () => {
    const homeDir = await mkdtemp(join(os.tmpdir(), "portr-config-"));
    try {
      const path = await writePortrConfig(
        {
          subdomain: "demo",
          server: "apps.dbx.tools",
          sshUrl: "portr-ssh.apps.dbx.tools:443",
          token: "secret",
          port: 8000,
        },
        { HOME: homeDir },
      );
      const rendered = await readFile(path, "utf8");
      assert.match(rendered, /^ssh_url: portr-ssh\.apps\.dbx\.tools:443$/m);
      assert.equal((await stat(path)).mode & 0o777, 0o600);
      const other = await writePortrConfig(
        {
          subdomain: "other",
          server: "apps.dbx.tools",
          sshUrl: "portr-ssh.apps.dbx.tools:443",
          token: "other-secret",
          port: 8686,
        },
        { HOME: homeDir },
      );
      assert.notEqual(path, other);
      assert.equal(await readFile(path, "utf8"), rendered);
    } finally {
      await rm(homeDir, { recursive: true, force: true });
    }
  });
});

describe("normalizePortrOutput", () => {
  it("removes pictographs from portr lifecycle logs", () => {
    const rocket = String.fromCodePoint(0x1f680);
    const stop = String.fromCodePoint(0x1f6d1);
    assert.equal(
      normalizePortrOutput(
        `${rocket} Starting tunnel: demo (localhost:8000)\n${stop} Shutting down tunnels...\n`,
      ),
      "Starting tunnel: demo (localhost:8000)\nShutting down tunnels...\n",
    );
  });
});

describe("probePortrPublicUrl", () => {
  it("treats an unregistered subdomain as unhealthy", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(null, {
        status: 404,
        headers: { "x-portr-error": "true", "x-portr-error-reason": "unregistered-subdomain" },
      })) as typeof fetch;
    try {
      assert.equal(await probePortrPublicUrl("https://lensiq.apps.dbx.tools"), false);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  for (const [reason, healthy] of [
    ["local-server-not-online", true],
    ["connection-lost", false],
    [undefined, false],
  ] as const) {
    it(`treats x-portr-error reason ${reason ?? "(missing)"} as ${healthy ? "healthy" : "unhealthy"}`, async () => {
      const originalFetch = globalThis.fetch;
      globalThis.fetch = (async () =>
        new Response(null, {
          status: 502,
          headers: {
            "x-portr-error": "true",
            ...(reason ? { "x-portr-error-reason": reason } : {}),
          },
        })) as typeof fetch;
      try {
        assert.equal(await probePortrPublicUrl("https://lensiq.apps.dbx.tools"), healthy);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  }

  it("treats an auth challenge as healthy (tunnel is registered)", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(null, {
        status: 401,
        headers: { "content-type": "text/html" },
      })) as typeof fetch;
    try {
      assert.equal(await probePortrPublicUrl("https://lensiq.apps.dbx.tools"), true);
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});

describe("portrAssetName", () => {
  it("selects Darwin and Linux architecture assets", () => {
    assert.equal(portrAssetName("1.0.13", "darwin", "arm64"), "portr_1.0.13_Darwin_arm64.zip");
    assert.equal(portrAssetName("1.0.13", "darwin", "x64"), "portr_1.0.13_Darwin_x86_64.zip");
    assert.equal(portrAssetName("1.0.13", "linux", "arm64"), "portr_1.0.13_Linux_arm64.zip");
    assert.equal(portrAssetName("1.0.13", "linux", "x64"), "portr_1.0.13_Linux_x86_64.zip");
    assert.equal(
      portrAssetName("1.0.15-sse.2", "darwin", "arm64"),
      "portr_1.0.15-sse.2_Darwin_arm64.zip",
    );
  });

  it("rejects platforms without a published asset", () => {
    assert.throws(() => portrAssetName("1.0.13", "win32", "x64"), /no supported release asset/);
    assert.throws(() => portrAssetName("1.0.13", "linux", "riscv64"), /no supported release asset/);
  });
});
