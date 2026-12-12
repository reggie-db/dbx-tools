import assert from "node:assert/strict";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { pathToFileURL } from "node:url";

describe("authentication debug logging", () => {
  it("records auth-type preference order and selection reasons without credential material", () => {
    const preferences = moduleUrl("src/profile-preference.ts");
    const result = Bun.spawnSync(
      [
        "bun",
        "--eval",
        `
      import { selectPreferredProfile } from ${JSON.stringify(preferences)};
      selectPreferredProfile([
        {name: "DEFAULT", authType: "pat"},
        {name: "user", authType: "databricks-cli"},
      ], "DEFAULT", {preferAuthType: ["databricks-cli", "pat"]});
    `,
      ],
      {
        env: { ...process.env, LOG_LEVEL: "debug" },
        stderr: "pipe",
        stdout: "pipe",
      },
    );
    const output = result.stdout.toString();
    assert.equal(result.exitCode, 0, output);
    assert.match(output, /applied Databricks auth-type preference/);
    assert.match(output, /preferAuthType:.*databricks-cli.*pat/);
    assert.match(output, /profile:.*user/);
    assert.match(output, /reason:.*preferred-auth-type/);
  });

  it("reports lifecycle decisions without serializing credentials", () => {
    const lifecycle = moduleUrl("src/_lifecycle.ts");
    const storage = moduleUrl("src/_storage.ts");
    const config = moduleUrl("src/config.ts");
    const script = `
      import { TokenLifecycle } from ${JSON.stringify(lifecycle)};
      import { MemoryCredentialStore } from ${JSON.stringify(storage)};
      import { AUTH_DEFAULTS } from ${JSON.stringify(config)};
      const provider = {
        authenticate: async () => ({
          accessToken: "SECRET_ACCESS_VALUE",
          refreshToken: "SECRET_REFRESH_VALUE",
          tokenType: "Bearer",
          expiry: new Date(Date.now() + 60_000).toISOString(),
          scopes: ["all-apis"],
        }),
        login: async () => { throw new Error("unexpected login"); },
        refresh: async () => { throw new Error("unexpected refresh"); },
        canAuthenticateSilently: () => true,
      };
      const client = new TokenLifecycle(
        "logging-profile",
        provider,
        new MemoryCredentialStore(),
        { ...AUTH_DEFAULTS, refreshBufferMs: 0 },
      );
      await client.token();
    `;
    const result = Bun.spawnSync(["bun", "--eval", script], {
      env: { ...process.env, LOG_LEVEL: "debug" },
      stderr: "pipe",
      stdout: "pipe",
    });
    const output = result.stdout.toString();
    assert.equal(result.exitCode, 0, output);
    assert.match(output, /DEBUG \[auth:lifecycle\] checked credential cache/);
    assert.match(output, /DEBUG \[auth:lifecycle\] credential saved/);
    assert.match(output, /DEBUG \[auth:memory-storage\] saved memory credential/);
    assert.doesNotMatch(output, /SECRET_ACCESS_VALUE|SECRET_REFRESH_VALUE/);
  });
});

function moduleUrl(path: string): string {
  return pathToFileURL(resolve(import.meta.dirname, "..", path)).href;
}
