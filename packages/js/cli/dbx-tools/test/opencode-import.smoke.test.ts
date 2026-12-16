import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { describe, it } from "node:test";

const forbidPlugins = String.raw`
  Bun.plugin({
    name: "forbid-opencode-plugin-runtime",
    setup(build) {
      build.onLoad({
        filter: /\/(?:@opencode\/|opencode-(?:model-provider|ai-decide)\/src\/)/
      }, ({ path }) => {
        throw new Error("Unexpected OpenCode plugin load: " + path);
      });
    }
  });
`;

const forbidLauncher = String.raw`
  Bun.plugin({
    name: "forbid-opencode-launcher-runtime",
    setup(build) {
      build.onLoad({ filter: /\/opencode\/src\/(?:runtime|config)\.ts$/ }, ({ path }) => {
        throw new Error("Unexpected OpenCode launcher load: " + path);
      });
    }
  });
`;

describe("OpenCode import boundaries", () => {
  it("imports the launcher package and resolves plugin paths without loading plugins", () => {
    const result = spawnSync(
      process.execPath,
      [
        "--eval",
        `${forbidPlugins}
        const { runOpenCode, resolveOpenCodePluginReferences } = await import("@dbx-tools/opencode");
        if (typeof runOpenCode !== "function") throw new Error("Missing launcher");
        console.log(JSON.stringify(await resolveOpenCodePluginReferences()));
        `,
      ],
      { cwd: import.meta.dirname, encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
    const references = JSON.parse(result.stdout) as Record<string, unknown>;
    assert.equal(typeof references.modelProvider, "string");
    assert.equal(typeof references.aiDecide, "string");
  });

  it("imports the renamed CLI subpath without loading the launcher", () => {
    const result = spawnSync(
      process.execPath,
      [
        "--eval",
        `${forbidPlugins}
        ${forbidLauncher}
        const { buildProgram } = await import("@dbx-tools/cli/opencode");
        console.log(buildProgram().helpInformation());
        `,
      ],
      { cwd: import.meta.dirname, encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Usage: dbx opencode/);
  });

  it("rejects the removed code command without loading the launcher", () => {
    const result = spawnSync(
      process.execPath,
      [
        "--eval",
        `${forbidPlugins}
        ${forbidLauncher}
        const { buildProgram } = await import("../src/cli/program.ts");
        await buildProgram().parseAsync(["code"], { from: "user" });
        `,
      ],
      { cwd: import.meta.dirname, encoding: "utf8" },
    );
    assert.equal(result.status, 1, result.stderr);
    assert.match(result.stderr, /unknown command 'code'/);
  });

  for (const args of [["--help"], ["opencode", "--help"], ["auth", "--help"]]) {
    it(`serves dbx ${args.join(" ")} without loading launcher or plugin runtimes`, () => {
      const result = spawnSync(
        process.execPath,
        [
          "--eval",
          `${forbidPlugins}
          ${forbidLauncher}
          const { buildProgram } = await import("../src/cli/program.ts");
          await buildProgram().parseAsync(${JSON.stringify(args)}, { from: "user" });
          `,
        ],
        { cwd: import.meta.dirname, encoding: "utf8" },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.match(result.stdout, /Usage: dbx/);
      assert.match(result.stdout, /Options:/);
    });
  }
});
