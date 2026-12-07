import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { toNumber } from "@dbx-tools/shared-core";
import { parse as parseYaml } from "yaml";
import {
  ENV_ONLY,
  environmentKeys,
  flattenAppEnv,
  name,
  port,
  resolveValue,
  string as configString,
  text,
} from "../src/config-utils.ts";

describe("app YAML subset parity", () => {
  it("matches shared YAML 1.2 scalar fixtures", () => {
    const fixturePath = resolve(
      import.meta.dirname,
      "../../../../test/fixtures/config/app-yaml.json",
    );
    const fixtures = JSON.parse(readFileSync(fixturePath, "utf8")) as Array<{
      name: string;
      source: string;
      expected: Record<string, string>;
    }>;

    for (const fixture of fixtures) {
      assert.deepEqual(flattenAppEnv(parseYaml(fixture.source)), fixture.expected, fixture.name);
    }
  });
});

/**
 * Default bundle fallback is Node-only because it shells out to the Databricks
 * CLI. The app-shape rules used to flatten `config.env` are pinned here.
 *
 * Each case runs in a CHILD process, because a stub `databricks` CLI is only
 * reachable through the `env` handed to a spawn - mutating `process.env.PATH` in
 * this process would leave `bundleFile` running the real CLI.
 */
describe("default bundle source", () => {
  it("reads the single app's config.env", () => {
    const result = probe(
      { resources: { apps: { demo: { config: { env: [{ name: "SAMPLE", value: "app" }] } } } } },
      ["SAMPLE"],
    );
    assert.deepEqual(result.values, ["app"]);
    assert.equal(result.file, true);
  });

  it("ignores root variables", () => {
    const result = probe(
      {
        resources: { apps: { demo: { config: { env: [{ name: "SAMPLE", value: "app" }] } } } },
        variables: { root_only: { value: "variable" } },
      },
      ["ROOT_ONLY", "SAMPLE"],
    );
    assert.deepEqual(result.values, [null, "app"]);
  });

  it("yields nothing when more than one app is defined", () => {
    const result = probe(
      {
        resources: {
          apps: {
            one: { config: { env: [{ name: "SAMPLE", value: "first" }] } },
            two: { config: { env: [{ name: "SAMPLE", value: "second" }] } },
          },
        },
      },
      ["SAMPLE"],
    );
    assert.deepEqual(result.values, [null]);
    assert.equal(result.file, true);
  });

  it("yields nothing when the single app carries no config.env", () => {
    const result = probe({ resources: { apps: { demo: { source_code_path: "." } } } }, ["SAMPLE"]);
    assert.equal(result.file, true);
    assert.deepEqual(result.values, [null]);
  });

  it("caches parsed bundle validation by path", () => {
    const result = probe(
      { resources: { apps: { demo: { config: { env: [{ name: "SAMPLE", value: "app" }] } } } } },
      ["SAMPLE", "SAMPLE"],
    );
    assert.deepEqual(result.values, ["app", "app"]);
    assert.equal(result.calls, 1);
  });

  it("passes only the explicit profile to bundle validation", () => {
    const result = probe({ resources: { apps: { demo: { config: { env: [] } } } } }, [], {
      ambientProfile: "ambient",
      profile: "resolved",
    });
    assert.deepEqual(result.arguments.slice(-2), ["--profile", "resolved"]);
    assert.equal(result.childProfile, "unset");
  });
});

interface ProbeResult {
  arguments: string[];
  childProfile: string;
  file: boolean;
  values: (string | null)[];
  calls: number;
}

/**
 * Resolve `keys` from a bundle whose `databricks bundle validate` prints
 * `payload`. Earlier default sources are empty, so lookup reaches the bundle
 * without any AppKit context or package dependency.
 */
function probe(
  payload: Record<string, unknown>,
  keys: string[],
  options: { ambientProfile?: string; profile?: string } = {},
): ProbeResult {
  const root = mkdtempSync(join(tmpdir(), "dbx-tools-config-"));
  try {
    const bin = join(root, "bin");
    const counter = join(root, ".calls");
    const argumentsFile = join(root, ".arguments");
    const profileFile = join(root, ".profile");
    const output = join(root, ".output");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(root, "package.json"), '{"name":"fixture"}\n');
    writeFileSync(join(root, "databricks.yml"), "bundle: {}\n");
    writeFileSync(output, JSON.stringify(payload));
    const stub = join(bin, "databricks");
    writeFileSync(
      stub,
      [
        "#!/bin/sh",
        `echo call >> ${quote(counter)}`,
        `printf '%s\\n' "$@" > ${quote(argumentsFile)}`,
        `printf '%s' "\${DATABRICKS_CONFIG_PROFILE-unset}" > ${quote(profileFile)}`,
        `cat ${quote(output)}`,
        "",
      ].join("\n"),
    );
    chmodSync(stub, 0o755);
    const fixture = resolve(dirname(new URL(import.meta.url).pathname), "fixtures/bundle-probe.ts");
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined) env[key] = value;
    }
    delete env.DBX_TOOLS_CONFIG_BUNDLE;
    delete env.NODE_ENV;
    env.DBX_TOOLS_DATABRICKS_APP_ENV = "false";
    if (options.ambientProfile) env.DATABRICKS_CONFIG_PROFILE = options.ambientProfile;
    if (options.profile) env.PROBE_BUNDLE_PROFILE = options.profile;
    env.PATH = `${bin}:${process.env.PATH ?? ""}`;
    const result = spawnSync(process.execPath, [fixture, root, ...keys], {
      encoding: "utf8",
      env,
    });
    assert.equal(result.status, 0, result.stderr);
    const parsed = JSON.parse(result.stdout.trim()) as Omit<ProbeResult, "calls">;
    return {
      ...parsed,
      arguments: readFileSync(argumentsFile, "utf8").trim().split("\n"),
      childProfile: readFileSync(profileFile, "utf8"),
      calls: lineCount(counter),
    };
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}

describe("port", () => {
  it("accepts only bounded TCP ports", () => {
    assert.equal(port("443", "UNUSED", 8000), 443);
    assert.equal(port(65_535, "UNUSED", 8000), 65_535);
    assert.equal(port(0, "UNUSED", 8000), 8000);
    assert.equal(port(65_536, "UNUSED", 8000), 8000);
    assert.equal(port("not-a-port", "UNUSED", 0), 0);
  });
});

describe("toNumber", () => {
  it("uses the shared finite-number coercion", () => {
    assert.equal(toNumber("15,000"), 15_000);
    assert.equal(toNumber(""), undefined);
    assert.equal(toNumber("not-a-number"), undefined);
  });
});

describe("constant config source", () => {
  it("is first by default", () => {
    const key = `CONFIG_${crypto.randomUUID().replaceAll("-", "_")}`;
    process.env[key] = "environment";
    try {
      assert.equal(text(key, { data: { [key]: "configured" }, scope: [] }), "configured");
    } finally {
      delete process.env[key];
    }
  });

  it("is appended last when custom sources omit it", () => {
    const key = `CONFIG_${crypto.randomUUID().replaceAll("-", "_")}`;
    process.env[key] = "environment";
    try {
      assert.equal(
        text(key, {
          data: { [key]: "configured" },
          scope: [],
          sources: ["app", "env"],
        }),
        "environment",
      );
      delete process.env[key];
      assert.equal(
        text(key, {
          data: { [key]: ["", "configured"] },
          scope: [],
          sources: ["app", "env"],
        }),
        "configured",
      );
    } finally {
      delete process.env[key];
    }
  });
});

describe("resolved config values", () => {
  it("normalizes human-friendly environment names", () => {
    assert.deepEqual(environmentKeys("lakebaseEndpoint"), [
      "lakebaseEndpoint",
      "LAKEBASEENDPOINT",
      "LAKEBASE_ENDPOINT",
    ]);
  });

  it("adds the dbx-tools scope exactly once for bare config keys", () => {
    const canonical = "DBX_TOOLS_POSTGRES_ROLE";
    const doubled = "DBX_TOOLS_DBX_TOOLS_POSTGRES_ROLE";
    process.env[canonical] = "canonical";
    process.env[doubled] = "doubled";
    try {
      assert.equal(name("POSTGRES_ROLE"), canonical);
      assert.equal(configString(undefined, "POSTGRES_ROLE"), "canonical");
    } finally {
      delete process.env[canonical];
      delete process.env[doubled];
    }
  });

  it("keeps standard external environment names exact", () => {
    process.env.DATABRICKS_APP_PORT = "8000";
    try {
      assert.equal(configString(undefined, "DATABRICKS_APP_PORT", ENV_ONLY), "8000");
    } finally {
      delete process.env.DATABRICKS_APP_PORT;
    }
  });

  it("prefers bundle data before app data", () => {
    assert.equal(
      resolveValue("SAMPLE", {
        appData: { env: [{ name: "SAMPLE", value: "from-app" }] },
        bundleData: {
          resources: {
            apps: {
              demo: { config: { env: [{ name: "SAMPLE", value: "from-bundle" }] } },
            },
          },
        },
        scope: [],
        sources: ["bundle", "app"],
      }),
      "from-bundle",
    );
  });

  it("resolves bundle and app resource references", () => {
    assert.equal(
      resolveValue("WAREHOUSE", {
        appData: {
          env: [{ name: "WAREHOUSE", valueFrom: "warehouse" }],
          resources: [{ name: "warehouse", sql_warehouse: { id: "abc123" } }],
        },
        scope: [],
        sources: "app",
      }),
      "abc123",
    );
    assert.equal(
      resolveValue("DATABASE", {
        bundleData: {
          resources: {
            apps: {
              demo: {
                config: { env: [{ name: "DATABASE", value_from: "postgres" }] },
                resources: [{ name: "postgres", postgres: { database: "appdb" } }],
              },
            },
          },
        },
        scope: [],
        sources: "bundle",
      }),
      "appdb",
    );
  });
});

describe("config file discovery", () => {
  it("caches a missing dotenv file", () => {
    const root = mkdtempSync(join(tmpdir(), "dbx-tools-config-missing-"));
    try {
      writeFileSync(join(root, "package.json"), '{"name":"fixture"}\n');
      const key = `MISSING_${crypto.randomUUID().replaceAll("-", "_")}`;
      const options = { cwd: root, scope: [] as const, sources: "dotenv" as const };
      assert.equal(text(key, options), undefined);
      writeFileSync(join(root, ".env"), `${key}=late\n`);
      assert.equal(text(key, options), undefined);
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });
});

function quote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function lineCount(path: string): number {
  try {
    return readFileSync(path, "utf8").trim().split("\n").filter(Boolean).length;
  } catch {
    return 0;
  }
}
