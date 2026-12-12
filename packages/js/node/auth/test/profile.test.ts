import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { AuthType, databricksProfileListSchema, TargetKind } from "@dbx-tools/shared-auth";

import {
  invalidateConfigFile,
  listDatabricksProfiles,
  parseDatabricksConfig,
  resolveDatabricksProfile,
} from "../src/_profile-config.ts";
import { selectPreferredProfile } from "../src/profile-preference.ts";
import { resolveProfile } from "../src/profile.ts";

async function withConfig(source: string, action: (path: string) => void | Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "dbx-tools-auth-profile-"));
  const path = join(directory, "config");
  try {
    await writeFile(path, source);
    await action(path);
  } finally {
    invalidateConfigFile(path);
    await rm(directory, { recursive: true, force: true });
  }
}

describe("Databricks profile resolution", () => {
  it("parses profiles through standard INI rules", () => {
    const config = parseDatabricksConfig(
      `[DEFAULT]\nhost=https://example.cloud.databricks.com\ntoken = value=with=equals\n`,
    );
    assert.equal(config.get("DEFAULT")?.get("host"), "https://example.cloud.databricks.com");
    assert.equal(config.get("DEFAULT")?.get("token"), "value=with=equals");
  });

  it("preserves dots in Databricks profile names", () => {
    const name = "oauth.cloud.databricks.com-workspace";
    const config = parseDatabricksConfig(`[${name}]\nhost=https://example.cloud.databricks.com\n`);

    assert.equal(config.get(name)?.get("host"), "https://example.cloud.databricks.com");
    assert.equal(config.has("oauth"), false);
  });

  it("returns null instead of manufacturing DEFAULT when no profile exists", async () => {
    await withConfig("", (configFile) => {
      assert.equal(resolveProfile({ configFile }), null);
    });
  });

  it("returns null when the selected profile is incomplete", async () => {
    await withConfig("[DEFAULT]\nauth_type=pat\ntoken=unused\n", (configFile) => {
      assert.equal(resolveProfile({ configFile, profile: "DEFAULT" }), null);
    });
  });

  it("discovers a configured DEFAULT profile automatically", async () => {
    await withConfig(
      "[DEFAULT]\nhost=https://example.cloud.databricks.com\nauth_type=databricks-cli\n",
      (configFile) => {
        assert.equal(resolveProfile({ configFile })?.name, "DEFAULT");
      },
    );
  });

  it("prefers one matching CLI profile over an implicit M2M default", async () => {
    await withConfig(
      `[__settings__]\ndefault_profile = service\n\n[service]\nhost = https://example.cloud.databricks.com\nclient_id = service-id\nclient_secret = secret\n\n[user]\nhost = https://example.cloud.databricks.com\nauth_type = databricks-cli\n`,
      (configFile) => {
        const profile = resolveDatabricksProfile({ configFile }, {});
        assert.equal(profile.name, "user");
        assert.equal(profile.authType, AuthType.DatabricksCli);
      },
    );
  });

  it("never remaps an explicit profile", async () => {
    await withConfig(
      `[service]\nhost = https://example.cloud.databricks.com\nclient_id = service-id\nclient_secret = secret\n\n[user]\nhost = https://example.cloud.databricks.com\nauth_type = databricks-cli\n`,
      (configFile) => {
        const profile = resolveDatabricksProfile({ configFile, profile: "service" }, {});
        assert.equal(profile.name, "service");
        assert.equal(profile.authType, AuthType.OAuthM2M);
      },
    );
  });

  it("deliberately prefers same-target CLI user auth over a PAT DEFAULT", async () => {
    await withConfig(
      `[DEFAULT]
host=https://example.cloud.databricks.com
token=private-pat

[user]
host=https://example.cloud.databricks.com
auth_type=databricks-cli

[machine]
host=https://example.cloud.databricks.com
client_id=service
client_secret=private-secret
`,
      (configFile) => {
        assert.equal(resolveDatabricksProfile({ configFile }, {}).name, "user");
        assert.equal(
          resolveDatabricksProfile(
            {
              configFile,
              preferAuthType: [AuthType.DatabricksCli, AuthType.PersonalAccessToken],
            },
            {},
          ).name,
          "user",
        );
        assert.equal(
          resolveDatabricksProfile({ configFile, preferAuthType: AuthType.PersonalAccessToken }, {})
            .name,
          "DEFAULT",
        );
        assert.equal(
          resolveDatabricksProfile(
            { configFile, preferAuthType: [AuthType.OAuthM2M, AuthType.DatabricksCli] },
            {},
          ).name,
          "machine",
        );
        for (const options of [
          { preferAuthType: [] },
          { preferUserToMachine: false },
          { preferUserToMachine: false, preferAuthType: AuthType.DatabricksCli },
          { profile: "DEFAULT" },
        ]) {
          assert.equal(resolveDatabricksProfile({ configFile, ...options }, {}).name, "DEFAULT");
        }
        assert.equal(
          resolveDatabricksProfile(
            { configFile, preferAuthType: AuthType.DatabricksCli },
            { DATABRICKS_CONFIG_PROFILE: "DEFAULT" },
          ).name,
          "DEFAULT",
        );
      },
    );
  });

  it("keeps the automatic choice when the winning auth type is ambiguous", async () => {
    await withConfig(
      `[DEFAULT]\nhost=https://example.cloud.databricks.com\ntoken=private\n
[user-a]\nhost=https://example.cloud.databricks.com\nauth_type=databricks-cli\n
[user-b]\nhost=https://example.cloud.databricks.com\nauth_type=databricks-cli\n`,
      (configFile) => {
        assert.equal(resolveDatabricksProfile({ configFile }, {}).name, "DEFAULT");
      },
    );
  });

  it("never prefers another host, account, or workspace over the selected target", async () => {
    for (const candidate of [
      "host=https://other.cloud.databricks.com",
      "host=https://example.cloud.databricks.com\naccount_id=other-account",
      "host=https://example.cloud.databricks.com\nworkspace_id=other-workspace",
    ]) {
      await withConfig(
        `[DEFAULT]
host=https://example.cloud.databricks.com
account_id=selected-account
workspace_id=selected-workspace
token=private

[user]
${candidate}
auth_type=databricks-cli
`,
        (configFile) => {
          assert.equal(resolveDatabricksProfile({ configFile }, {}).name, "DEFAULT");
        },
      );
    }
  });

  it("does not guess among tied target-scoped profiles without an automatic selection", () => {
    const candidates = [
      { name: "user-a", authType: AuthType.DatabricksCli },
      { name: "user-b", authType: AuthType.DatabricksCli },
      { name: "pat", authType: AuthType.PersonalAccessToken },
    ];
    assert.equal(selectPreferredProfile(candidates, undefined), undefined);
    assert.equal(selectPreferredProfile(candidates, "pat")?.name, "pat");
    assert.equal(selectPreferredProfile(candidates, "user-a")?.name, "user-a");
    assert.equal(
      selectPreferredProfile(candidates, "pat", { preferAuthType: [AuthType.AppOnBehalfOf] })?.name,
      "pat",
    );
  });

  it("validates auth preferences even when an explicit profile bypasses re-ranking", () => {
    assert.throws(
      () =>
        resolveDatabricksProfile(
          {
            profile: "explicit",
            host: "https://example.cloud.databricks.com",
            preferAuthType: "unknown" as never,
          },
          {},
        ),
      /Invalid option/,
    );
  });

  it("preserves ambient credentials without evaluating unused profile preferences", async () => {
    await withConfig(
      "[DEFAULT]\nhost=https://example.cloud.databricks.com\nauth_type=pat\n",
      (configFile) => {
        const profile = resolveDatabricksProfile(
          { configFile },
          {
            DATABRICKS_HOST: "https://ambient.cloud.databricks.com",
            DATABRICKS_TOKEN: "ambient-token",
          },
        );
        assert.equal(profile.selectedProfile, undefined);
        assert.equal(profile.host, "https://ambient.cloud.databricks.com");
        assert.equal(profile.authType, AuthType.PersonalAccessToken);
        assert.equal(profile.accessToken, "ambient-token");
      },
    );
  });

  it("does not re-rank profiles beneath an explicit ambient auth type", async () => {
    await withConfig(
      `[DEFAULT]\nhost=https://example.cloud.databricks.com\ntoken=private\n
[user]\nhost=https://example.cloud.databricks.com\nauth_type=databricks-cli\n`,
      (configFile) => {
        assert.equal(
          resolveDatabricksProfile(
            { configFile },
            {
              DATABRICKS_AUTH_TYPE: AuthType.PersonalAccessToken,
            },
          ).name,
          "DEFAULT",
        );
      },
    );
  });

  it("isolates an explicit profile from ambient Databricks credentials", async () => {
    await withConfig(
      `[selected]\nhost = https://selected.cloud.databricks.com\nworkspace_id = selected-workspace\nauth_type = pat\ntoken = selected-token\n`,
      (configFile) => {
        const profile = resolveDatabricksProfile(
          { configFile },
          {
            DATABRICKS_CONFIG_PROFILE: "selected",
            DATABRICKS_HOST: "https://ambient.cloud.databricks.com",
            DATABRICKS_WORKSPACE_ID: "ambient-workspace",
            DATABRICKS_AUTH_TYPE: "pat",
            DATABRICKS_TOKEN: "ambient-token",
          },
        );
        assert.equal(profile.host, "https://selected.cloud.databricks.com");
        assert.equal(profile.workspaceId, "selected-workspace");
        assert.equal(profile.accessToken, "selected-token");
        assert.equal(profile.authType, AuthType.PersonalAccessToken);
      },
    );
  });

  it("changes the PAT cache identity when the configured token changes", () => {
    const left = resolveDatabricksProfile(
      {
        profile: "PAT",
        host: "https://example.cloud.databricks.com",
        authType: AuthType.PersonalAccessToken,
        accessToken: "left",
      },
      {},
    );
    const right = resolveDatabricksProfile(
      {
        profile: "PAT",
        host: "https://example.cloud.databricks.com",
        authType: AuthType.PersonalAccessToken,
        accessToken: "right",
      },
      {},
    );
    assert.notEqual(left.cacheKey, right.cacheKey);
    assert.equal(left.cacheKey.includes("left"), false);
    assert.equal(right.cacheKey.includes("right"), false);
  });

  it("lists secret-free profiles and honors default_profile", async () => {
    await withConfig(
      `[__settings__]\ndefault_profile = account\n\n[account]\nhost = https://accounts.cloud.databricks.com\naccount_id = account-id\nclient_id = client-id\nclient_secret = do-not-return\n`,
      (configFile) => {
        const profiles = listDatabricksProfiles(configFile, true, {});
        assert.deepEqual(profiles, [
          {
            name: "account",
            host: "https://accounts.cloud.databricks.com",
            accountId: "account-id",
            target: TargetKind.Account,
            authType: AuthType.OAuthM2M,
            principal: "client-id",
          },
        ]);
        assert.deepEqual(databricksProfileListSchema.parse(profiles), profiles);
        assert.equal(JSON.stringify(profiles).includes("do-not-return"), false);
        assert.equal(resolveDatabricksProfile({ configFile }, {}).name, "account");
      },
    );
  });

  it("infers account targets for account hosts on every cloud", async () => {
    for (const host of [
      "https://accounts.azuredatabricks.net",
      "https://accounts.gcp.databricks.com",
    ]) {
      await withConfig(
        `[account]\nhost = ${host}\naccount_id = account-id\nclient_id = client-id\nclient_secret = secret\n`,
        (configFile) => {
          const [profile] = listDatabricksProfiles(configFile, true, {});
          assert.equal(profile?.target, TargetKind.Account, host);
        },
      );
    }
  });

  it("prefers App OBO over App SP when a request token exists", () => {
    const profile = resolveDatabricksProfile(
      {
        requestHeaders: { Authorization: "Bearer request-token" },
      },
      {
        DBX_TOOLS_DATABRICKS_APP_ENV: "true",
        DATABRICKS_HOST: "https://example.cloud.databricks.com",
        DATABRICKS_CLIENT_ID: "app-id",
        DATABRICKS_CLIENT_SECRET: "app-secret",
      },
    );
    assert.equal(profile.authType, AuthType.AppOnBehalfOf);
    assert.equal(profile.accessToken, "request-token");
  });

  it("ignores a nonexistent inherited environment profile", () => {
    const profile = resolveDatabricksProfile(
      {},
      {
        DATABRICKS_CONFIG_FILE: join(tmpdir(), "dbx-tools-auth-missing-machine-profile"),
        DATABRICKS_CONFIG_PROFILE: "DEFAULT",
        DATABRICKS_HOST: "https://example.cloud.databricks.com",
        DATABRICKS_CLIENT_ID: "app-id",
        DATABRICKS_CLIENT_SECRET: "app-secret",
      },
    );

    assert.equal(profile.authType, AuthType.OAuthM2M);
    assert.equal(profile.name, "ambient");
    assert.equal(profile.selectedProfile, undefined);
    assert.equal(profile.host, "https://example.cloud.databricks.com");
    assert.equal(profile.clientId, "app-id");
  });
});
