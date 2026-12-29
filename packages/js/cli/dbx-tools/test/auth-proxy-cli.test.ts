import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { AuthProxyCliOptionsSchema, type DatabricksFetchOptions } from "@dbx-tools/auth-fetch";

import { authProxyServiceDefinition, buildProgram } from "../src/auth-proxy/cli.ts";

const APP = "https://ai-transformation-queue-7474644928866155.aws.databricksapps.com";

async function run(
  args: string[],
  files: Record<string, string> = {},
): Promise<DatabricksFetchOptions> {
  let started: DatabricksFetchOptions | undefined;
  const program = buildProgram("dbx auth-proxy", {
    async start(options) {
      started = options;
    },
    async readConfig(path) {
      const text = files[path];
      if (text === undefined) throw new Error(`missing ${path}`);
      return text;
    },
  });
  program.exitOverride();
  await program.parseAsync(["node", "dbx-auth-proxy", ...args]);
  assert.ok(started, "start was not called");
  return started;
}

describe("auth-proxy CLI", () => {
  it("creates and reuses its bearer-token file through auth-fetch", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dbx-tools-auth-proxy-token-"));
    const path = join(directory, "nested", "token");
    try {
      const first = await run(["--bearer-token-file", path, "--no-allow-loopback"]);
      const token = (await readFile(path, "utf8")).trim();
      assert.match(token, /^[A-Za-z0-9_-]{43}$/);
      assert.equal(first.bearerToken, token);
      assert.equal(first.allowLoopback, false);
      assert.equal((await run(["--bearer-token-file", path])).bearerToken, token);
      if (process.platform !== "win32") {
        assert.equal((await stat(path)).mode & 0o777, 0o600);
      }
    } finally {
      await rm(directory, { force: true, recursive: true });
    }
  });

  it("documents schema-derived flags without starting", () => {
    let started = false;
    const program = buildProgram("dbx auth-proxy", {
      async start() {
        started = true;
      },
    });
    const help = program.helpInformation();
    for (const flag of [
      "--listen <value>",
      "--profile <value>",
      "--upstream <value>",
      "--path-host",
      "--subdomain",
      "--policy <value>",
      "--strip <value>",
      "--verify",
      "--login",
      "--config <value>",
      "--bearer-token-file <value>",
    ]) {
      assert.ok(help.includes(flag), flag);
    }
    assert.match(help, /AUTH_PROXY_UPSTREAM/);
    assert.doesNotMatch(help, /--bearer-token <value>/);
    assert.doesNotMatch(help, /--routes/);
    assert.match(help, /service/);
    assert.equal(started, false);
  });

  it("starts a static upstream from flags", async () => {
    const options = await run([
      "--profile",
      "FEVM-AI-TRANSFORMATION",
      "--upstream",
      APP,
      "--listen",
      "127.0.0.1:8765",
    ]);
    assert.equal(options.upstream, APP);
    assert.equal(options.profile, "FEVM-AI-TRANSFORMATION");
    assert.deepEqual(options.listen, { scheme: "tcp", host: "127.0.0.1", port: 8765 });
  });

  it("uses the ambient Databricks profile only as a fallback", async () => {
    const previous = process.env.DATABRICKS_CONFIG_PROFILE;
    process.env.DATABRICKS_CONFIG_PROFILE = "AMBIENT";
    try {
      const options = await run([]);
      assert.equal(options.profile, undefined);
      assert.equal(options.fallbackProfile, "AMBIENT");
      assert.equal((await run(["--profile", "EXPLICIT"])).profile, "EXPLICIT");
    } finally {
      if (previous === undefined) delete process.env.DATABRICKS_CONFIG_PROFILE;
      else process.env.DATABRICKS_CONFIG_PROFILE = previous;
    }
  });

  it("passes ordered ambient auth preferences without pinning a profile", async () => {
    const options = await run([
      "--prefer-auth-type",
      "databricks-cli,pat",
      "--prefer-auth-type",
      "oauth-m2m",
    ]);
    assert.equal(options.profile, undefined);
    assert.deepEqual(options.preferAuthType, ["databricks-cli", "pat", "oauth-m2m"]);
    const args =
      authProxyServiceDefinition(AuthProxyCliOptionsSchema.parse(options)).command?.arguments ?? [];
    assert.ok(args.includes("--prefer-auth-type"));
    assert.equal(args.includes("--profile"), false);
  });

  it("reports the schema path of an invalid config file", async () => {
    await assert.rejects(
      run(["--profile", "p", "--config", "/proxy.json"], {
        "/proxy.json": JSON.stringify({ routes: [{ match: { pathPrefix: "/api/" } }] }),
      }),
      /routes\.0\.upstream/,
    );
  });

  it("rejects a config file that is not a JSON object", async () => {
    await assert.rejects(
      run(["--config", "/proxy.json"], { "/proxy.json": "{ not json" }),
      /^Error: Auth-proxy config \/proxy\.json is not valid JSON: /,
    );
    for (const text of ["[]", "null", "1", '"routes"']) {
      await assert.rejects(run(["--config", "/proxy.json"], { "/proxy.json": text }), {
        message: "Auth-proxy config /proxy.json must be a JSON object",
      });
    }
  });

  it("lets flags override config file values", async () => {
    const options = await run(
      ["--profile", "p", "--config", "/proxy.json", "--policy", "replace"],
      {
        "/proxy.json": JSON.stringify({
          policy: "preserve",
          routes: [
            { match: { pathPrefix: "/api/" }, upstream: APP },
            { fallback: "http://127.0.0.1:8766" },
          ],
        }),
      },
    );
    assert.equal(options.policy, "replace");
    assert.equal(options.profile, "p");
    assert.equal(options.routes?.length, 2);
  });

  it("defines a service that persists explicit options and never a bearer token", () => {
    const definition = authProxyServiceDefinition(
      {
        profile: "p",
        upstream: APP,
        bearerToken: "secret",
        listen: { scheme: "tcp", host: "127.0.0.1", port: 9000 },
      },
      { waitForAuth: "auto" },
    );
    assert.equal(definition.id, "dbx-tools.cli-auth-proxy");
    assert.equal(definition.command?.binName, "dbx-auth-proxy");
    const args = definition.command?.arguments ?? [];
    assert.ok(args.includes("--upstream"));
    assert.equal(
      args.some((arg) => arg.includes("secret")),
      false,
    );
    assert.equal(args.includes("--login"), false);
    assert.deepEqual(definition.menu, [
      { type: "url", label: "Auth proxy", url: "http://127.0.0.1:9000" },
    ]);
  });
});
