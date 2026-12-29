import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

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
  const keys = [
    "DBX_TOOLS_CONFIG_DOTENV",
    "DBX_TOOLS_CONFIG_BUNDLE",
    "DBX_TOOLS_CONFIG_APP",
    "TUNNEL_PUBLIC_DOMAIN",
    "PORTR_TOKEN",
    "PORTR_SERVER",
    "PORTR_SSH_URL",
  ];
  const previous = new Map<string, string | undefined>();
  beforeEach(() => {
    for (const key of keys) {
      previous.set(key, process.env[key]);
      delete process.env[key];
    }
    // Missing environment keys would otherwise fall through to project files.
    process.env.DBX_TOOLS_CONFIG_DOTENV = "false";
    process.env.DBX_TOOLS_CONFIG_BUNDLE = "false";
    process.env.DBX_TOOLS_CONFIG_APP = "false";
  });
  afterEach(() => {
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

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

  it("reads the token, server, and SSH endpoint from exact tunnel names", () => {
    process.env.PORTR_TOKEN = "env-token";
    process.env.PORTR_SERVER = "apps.example.com";
    process.env.PORTR_SSH_URL = "ssh.example.com:443";
    const resolved = resolvePortrConfig({ subdomain: "demo", port: 8000 });
    assert.deepEqual(resolved, {
      subdomain: "demo",
      server: "apps.example.com",
      sshUrl: "ssh.example.com:443",
      token: "env-token",
      port: 8000,
    });
    assert.equal(
      resolvePortrConfig({ subdomain: "demo", server: "explicit.example.com", port: 8000 })?.server,
      "explicit.example.com",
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
      assert.match(rendered, /^ssh_url: "portr-ssh\.apps\.dbx\.tools:443"$/m);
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

  it("registers multiple ports in one Portr client configuration", async () => {
    const homeDir = await mkdtemp(join(os.tmpdir(), "portr-multi-config-"));
    const first = {
      subdomain: "alpha",
      server: "apps.dbx.tools",
      sshUrl: "apps.dbx.tools:4444",
      token: "portr-secret",
      port: 8080,
    };
    const second = { ...first, subdomain: "beta", port: 8686 };
    try {
      const path = await writePortrConfig([first, second], { HOME: homeDir });
      const rendered = await readFile(path, "utf8");
      assert.match(rendered, /- name: "alpha"\n    subdomain: "alpha"\n    port: 8080/);
      assert.match(rendered, /- name: "beta"\n    subdomain: "beta"\n    port: 8686/);
      const special = "token: value # comment\nother: config";
      const escaped = await writePortrConfig({ ...first, token: special }, { HOME: homeDir });
      const secretLine = (await readFile(escaped, "utf8")).match(/^secret_key: (.*)$/m);
      assert.ok(secretLine?.[1]);
      assert.equal(JSON.parse(secretLine[1]), special);
      await assert.rejects(writePortrConfig([], { HOME: homeDir }), /at least one route/);
      await assert.rejects(
        writePortrConfig([first, first], { HOME: homeDir }),
        /unique subdomains/,
      );
      await assert.rejects(
        writePortrConfig([first, { ...second, token: "different" }], { HOME: homeDir }),
        /share a server, SSH endpoint, and token/,
      );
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
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async () =>
        new Response(null, {
          status: 404,
          headers: { "x-portr-error": "true", "x-portr-error-reason": "unregistered-subdomain" },
        }),
    });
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
      globalThis.fetch = new Proxy(originalFetch, {
        apply: async () =>
          new Response(null, {
            status: 502,
            headers: {
              "x-portr-error": "true",
              ...(reason ? { "x-portr-error-reason": reason } : {}),
            },
          }),
      });
      try {
        assert.equal(await probePortrPublicUrl("https://lensiq.apps.dbx.tools"), healthy);
      } finally {
        globalThis.fetch = originalFetch;
      }
    });
  }

  it("treats an auth challenge as healthy (tunnel is registered)", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = new Proxy(originalFetch, {
      apply: async () =>
        new Response(null, {
          status: 401,
          headers: { "content-type": "text/html" },
        }),
    });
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
