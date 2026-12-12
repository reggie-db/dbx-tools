import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";

import { type AccessToken, type AuthClient, type DatabricksAuthOptions } from "@dbx-tools/auth";
import { AuthType, TargetKind } from "@dbx-tools/shared-auth";
import { databricksEnvironmentNames } from "@dbx-tools/shared-core";

import { buildProgram } from "../src/auth/cli.ts";

const TOKEN: AccessToken = {
  accessToken: "access",
  tokenType: "Bearer",
  expiry: "2026-09-04T20:00:00Z",
  scopes: ["scope-a"],
};

function fakeAuth(calls: string[]): AuthClient {
  return {
    profile: "TEST",
    host: "https://example.cloud.databricks.com",
    target: TargetKind.Workspace,
    authType: AuthType.DatabricksCli,
    principal: "TEST",
    async logout() {
      calls.push("logout");
    },
    async token(options) {
      calls.push(`token:${JSON.stringify(options ?? {})}`);
      return TOKEN;
    },
    async headers() {
      return {
        authorization: "Bearer access",
        "x-databricks-org-id": "123",
      };
    },
  };
}

describe("auth CLI", () => {
  it("routes login and token operations through AuthClient", async () => {
    const cases = [
      { args: ["login"], expected: 'token:{"login":true}' },
      { args: ["token"], expected: "token:{}" },
      { args: ["token", "--no-login"], expected: 'token:{"login":false}' },
      { args: ["token", "--force-refresh"], expected: 'token:{"refresh":true}' },
      {
        args: ["token", "--force-refresh", "--no-login"],
        expected: 'token:{"login":false,"refresh":true}',
      },
    ];

    for (const testCase of cases) {
      const calls: string[] = [];
      const output: unknown[] = [];
      await buildProgram("dbx auth", {
        createAuthClient: async () => fakeAuth(calls),
        writeJson: (value) => output.push(value),
      }).parseAsync(testCase.args, { from: "user" });

      assert.deepEqual(calls, [testCase.expected]);
      assert.deepEqual(output, [
        {
          access_token: "access",
          token_type: "Bearer",
          expiry: "2026-09-04T20:00:00Z",
          scopes: ["scope-a"],
        },
      ]);
    }
  });

  it("writes plain tokens and authentication headers without duplicating auth logic", async () => {
    const tokenOutput: string[] = [];
    await buildProgram("dbx auth", {
      createAuthClient: async () => fakeAuth([]),
      writeText: (value) => tokenOutput.push(value),
    }).parseAsync(["token", "--format", "text"], { from: "user" });
    assert.deepEqual(tokenOutput, ["access"]);

    const headersOutput: unknown[] = [];
    await buildProgram("dbx auth", {
      createAuthClient: async () => fakeAuth([]),
      writeJson: (value) => headersOutput.push(value),
    }).parseAsync(["headers"], { from: "user" });
    assert.deepEqual(headersOutput, [
      {
        authorization: "Bearer access",
        "x-databricks-org-id": "123",
      },
    ]);
  });

  it("routes logout, profile, and status through AuthClient", async () => {
    const logoutCalls: string[] = [];
    await buildProgram("dbx auth", {
      createAuthClient: async () => fakeAuth(logoutCalls),
    }).parseAsync(["logout"], { from: "user" });
    assert.deepEqual(logoutCalls, ["logout"]);

    const statusCalls: string[] = [];
    const output: unknown[] = [];
    await buildProgram("dbx auth", {
      createAuthClient: async () => fakeAuth(statusCalls),
      writeJson: (value) => output.push(value),
    }).parseAsync(["status"], { from: "user" });
    assert.deepEqual(statusCalls, []);
    assert.deepEqual(output, [
      {
        profile: "TEST",
        host: "https://example.cloud.databricks.com",
        target: TargetKind.Workspace,
        authType: AuthType.DatabricksCli,
        principal: "TEST",
      },
    ]);

    const profileCalls: string[] = [];
    const profileOutput: string[] = [];
    await buildProgram("dbx auth", {
      createAuthClient: async () => fakeAuth(profileCalls),
      writeText: (value) => profileOutput.push(value),
    }).parseAsync(["profile"], { from: "user" });
    assert.deepEqual(profileCalls, []);
    assert.deepEqual(profileOutput, ["TEST"]);
  });

  it("describes automatic login and its opt-out", () => {
    const program = buildProgram("dbx auth");
    const help = program.helpInformation();
    const token = program.commands.find((command) => command.name() === "token");
    const profile = program.commands.find((command) => command.name() === "profile");

    assert.match(token?.description() ?? "", /logging in when needed/);
    assert.match(token?.helpInformation() ?? "", /--no-login/);
    assert.doesNotMatch(token?.helpInformation() ?? "", /--login-if-missing/);
    assert.match(profile?.description() ?? "", /configured or automatically detected profile/);
    assert.match(help, /DATABRICKS_CONFIG_PROFILE/);
    assert.doesNotMatch(help, /--host/);
  });

  it("translates CLI options without promoting ambient credentials to explicit overrides", async () => {
    let capturedOptions: DatabricksAuthOptions | undefined;
    const previousAuthType = process.env.DATABRICKS_AUTH_TYPE;
    const previousGroupId = process.env.DATABRICKS_GROUP_ID;
    const previousHost = process.env.DATABRICKS_HOST;
    process.env.DATABRICKS_AUTH_TYPE = AuthType.OAuthM2M;
    process.env.DATABRICKS_GROUP_ID = "group";
    process.env.DATABRICKS_HOST = "workspace.example.com";
    try {
      await buildProgram("dbx auth", {
        createAuthClient: async (options) => {
          capturedOptions = options;
          return fakeAuth([]);
        },
        writeJson: () => {},
      }).parseAsync(
        [
          "--profile",
          "TEST",
          "--target",
          "workspace",
          "--no-prefer-user-to-machine",
          "--scopes",
          "scope-a,scope-b",
          "--scopes",
          "scope-c",
          "--lock-timeout-ms",
          "12",
          "--login-timeout-ms",
          "34",
          "--refresh-buffer-ms",
          "-5",
          "login",
        ],
        { from: "user" },
      );
    } finally {
      if (previousAuthType === undefined) delete process.env.DATABRICKS_AUTH_TYPE;
      else process.env.DATABRICKS_AUTH_TYPE = previousAuthType;
      if (previousGroupId === undefined) delete process.env.DATABRICKS_GROUP_ID;
      else process.env.DATABRICKS_GROUP_ID = previousGroupId;
      if (previousHost === undefined) delete process.env.DATABRICKS_HOST;
      else process.env.DATABRICKS_HOST = previousHost;
    }

    assert.equal(capturedOptions?.profile, "TEST");
    assert.equal(capturedOptions?.target, "workspace");
    assert.equal(capturedOptions?.authType, undefined);
    assert.equal(capturedOptions?.groupId, undefined);
    assert.equal(capturedOptions?.host, undefined);
    assert.equal(capturedOptions?.preferUserToMachine, false);
    assert.deepEqual(capturedOptions?.scopes, ["scope-a", "scope-b", "scope-c"]);
    assert.equal(capturedOptions?.auth?.lockTimeoutMs, 12);
    assert.equal(capturedOptions?.auth?.loginTimeoutMs, 34);
    assert.equal(capturedOptions?.auth?.refreshBufferMs, -5);
  });

  it("accepts repeated and comma-separated auth preferences", async () => {
    let captured: DatabricksAuthOptions | undefined;
    await buildProgram("dbx auth", {
      createAuthClient: async (options) => {
        captured = options;
        return fakeAuth([]);
      },
      writeJson: () => {},
    }).parseAsync(
      ["--prefer-auth-type", "pat,oauth-m2m", "--prefer-auth-type", "databricks-cli", "status"],
      { from: "user" },
    );
    assert.deepEqual(captured?.preferAuthType, [
      AuthType.PersonalAccessToken,
      AuthType.OAuthM2M,
      AuthType.DatabricksCli,
    ]);
  });

  it("reads the auth preference environment binding and lets CLI values override it", async () => {
    const key = "DBX_TOOLS_AUTH_PREFER_AUTH_TYPE";
    const previous = process.env[key];
    process.env[key] = "pat,databricks-cli";
    try {
      for (const args of [[], ["--prefer-auth-type", "oauth-m2m"]]) {
        let captured: DatabricksAuthOptions | undefined;
        await buildProgram("dbx auth", {
          createAuthClient: async (options) => {
            captured = options;
            return fakeAuth([]);
          },
          writeJson: () => {},
        }).parseAsync([...args, "status"], { from: "user" });
        assert.deepEqual(
          captured?.preferAuthType,
          args.length
            ? [AuthType.OAuthM2M]
            : [AuthType.PersonalAccessToken, AuthType.DatabricksCli],
        );
      }
    } finally {
      if (previous === undefined) delete process.env[key];
      else process.env[key] = previous;
    }
  });

  it("rejects unknown auth preferences at the CLI boundary", async () => {
    await assert.rejects(
      buildProgram("dbx auth").parseAsync(["--prefer-auth-type", "unknown", "status"], {
        from: "user",
      }),
      /Invalid option|Invalid input/,
    );
  });

  describe("profile isolation through the published auth client", () => {
    let directory: string;
    let previousDirectory: string;
    let previousEnvironment: NodeJS.ProcessEnv;
    const selectedInfo = {
      profile: "selected",
      host: "https://selected.cloud.databricks.com",
      accountId: "selected-account",
      workspaceId: "selected-workspace",
      target: TargetKind.Workspace,
      authType: AuthType.PersonalAccessToken,
      principal: "selected",
    };

    beforeEach(async () => {
      directory = await mkdtemp(join(tmpdir(), "dbx-tools-auth-cli-"));
      previousDirectory = process.cwd();
      previousEnvironment = Object.fromEntries(
        Object.values(databricksEnvironmentNames).map((name) => [name, process.env[name]]),
      );
      for (const name of Object.values(databricksEnvironmentNames)) delete process.env[name];
      process.chdir(directory);
      const configFile = join(directory, "config");
      await writeFile(
        configFile,
        `[selected]
host = ${selectedInfo.host}
account_id = ${selectedInfo.accountId}
workspace_id = ${selectedInfo.workspaceId}
auth_type = ${selectedInfo.authType}
token = selected-token

[ambient]
host = https://ambient-profile.cloud.databricks.com
auth_type = pat
token = ambient-profile-token
`,
      );
      Object.assign(process.env, {
        [databricksEnvironmentNames.configFile]: configFile,
        [databricksEnvironmentNames.profile]: "ambient",
        [databricksEnvironmentNames.host]: "https://ambient.cloud.databricks.com",
        [databricksEnvironmentNames.accountId]: "ambient-account",
        [databricksEnvironmentNames.workspaceId]: "ambient-workspace",
        [databricksEnvironmentNames.authType]: AuthType.OAuthM2M,
        [databricksEnvironmentNames.clientId]: "ambient-client",
        [databricksEnvironmentNames.clientSecret]: "ambient-secret",
        [databricksEnvironmentNames.accessToken]: "ambient-token",
        [databricksEnvironmentNames.groupId]: "ambient-group",
      });
    });

    afterEach(async () => {
      process.chdir(previousDirectory);
      for (const [name, value] of Object.entries(previousEnvironment)) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
      await rm(directory, { recursive: true, force: true });
    });

    it("keeps CLI-selected profile identity and token together despite conflicting environment values", async () => {
      const output: unknown[] = [];
      for (const command of ["status", "headers"]) {
        await buildProgram("dbx auth", {
          writeJson: (value) => output.push(value),
        }).parseAsync([command, "--profile", selectedInfo.profile], { from: "user" });
      }

      assert.deepEqual(output, [
        selectedInfo,
        {
          authorization: "Bearer selected-token",
          "x-databricks-workspace-id": selectedInfo.workspaceId,
        },
      ]);
    });

    it("isolates an environment-selected profile from ambient credentials", async () => {
      process.env[databricksEnvironmentNames.profile] = selectedInfo.profile;
      const output: unknown[] = [];
      await buildProgram("dbx auth", {
        writeJson: (value) => output.push(value),
      }).parseAsync(["status"], { from: "user" });

      assert.deepEqual(output, [selectedInfo]);
    });

    it("ignores malformed ambient host and auth type when a profile is selected", async () => {
      process.env[databricksEnvironmentNames.host] = "http://[";
      process.env[databricksEnvironmentNames.authType] = "unsupported";
      const output: unknown[] = [];
      await buildProgram("dbx auth", {
        writeJson: (value) => output.push(value),
      }).parseAsync(["status", "--profile", selectedInfo.profile], { from: "user" });

      assert.deepEqual(output, [selectedInfo]);
    });

    it("resolves a dotenv-selected profile without promoting dotenv credentials", async () => {
      for (const name of Object.values(databricksEnvironmentNames)) {
        if (name !== databricksEnvironmentNames.configFile) delete process.env[name];
      }
      await writeFile(
        join(directory, ".env"),
        `${databricksEnvironmentNames.profile}=${selectedInfo.profile}
${databricksEnvironmentNames.host}=https://dotenv.cloud.databricks.com
${databricksEnvironmentNames.accountId}=dotenv-account
${databricksEnvironmentNames.workspaceId}=dotenv-workspace
${databricksEnvironmentNames.authType}=${AuthType.OAuthM2M}
${databricksEnvironmentNames.clientId}=dotenv-client
${databricksEnvironmentNames.groupId}=dotenv-group
`,
      );
      const output: unknown[] = [];
      await buildProgram("dbx auth", {
        writeJson: (value) => output.push(value),
      }).parseAsync(["status"], { from: "user" });

      assert.deepEqual(output, [selectedInfo]);
    });

    it("preserves ambient authentication when no profile is selected", async () => {
      delete process.env[databricksEnvironmentNames.profile];
      process.env[databricksEnvironmentNames.authType] = AuthType.PersonalAccessToken;
      const output: unknown[] = [];
      for (const command of ["status", "headers"]) {
        await buildProgram("dbx auth", {
          writeJson: (value) => output.push(value),
        }).parseAsync([command], { from: "user" });
      }

      assert.deepEqual(output, [
        {
          host: process.env[databricksEnvironmentNames.host],
          accountId: process.env[databricksEnvironmentNames.accountId],
          workspaceId: process.env[databricksEnvironmentNames.workspaceId],
          target: TargetKind.Workspace,
          authType: AuthType.PersonalAccessToken,
          principal: "ambient",
        },
        {
          authorization: "Bearer ambient-token",
          "x-databricks-workspace-id": process.env[databricksEnvironmentNames.workspaceId],
        },
      ]);
    });
  });
});
