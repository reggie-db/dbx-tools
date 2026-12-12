import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AuthType, authTypePreferenceSchema } from "@dbx-tools/shared-auth";

import { publicToken } from "../src/_lifecycle.ts";
import { TokenSchema } from "../src/_types.ts";
import { AccessTokenSchema } from "../src/client.ts";
import {
  AUTH_DEFAULTS,
  AuthOptionsSchema,
  DatabricksAuthOptionsSchema,
  type AuthOptions,
  type DatabricksAuthOptions,
} from "../src/config.ts";

describe("authentication contracts", () => {
  it("derives input options from schemas without requiring defaulted timing fields", () => {
    const auth: AuthOptions = { refreshBufferMs: 0 };
    const options: DatabricksAuthOptions = { auth, profile: "PROFILE" };
    assert.deepEqual(DatabricksAuthOptionsSchema.parse(options), {
      profile: "PROFILE",
      auth: { ...AUTH_DEFAULTS, refreshBufferMs: 0 },
      preferAuthType: authTypePreferenceSchema.parse(undefined),
    });
    assert.deepEqual(AuthOptionsSchema.parse({}), AUTH_DEFAULTS);
  });

  it("validates a single auth type or an ordered list without allowing unknown values", () => {
    for (const [input, expected] of [
      [AuthType.PersonalAccessToken, [AuthType.PersonalAccessToken]],
      [
        [AuthType.DatabricksCli, AuthType.PersonalAccessToken],
        [AuthType.DatabricksCli, AuthType.PersonalAccessToken],
      ],
      [[], []],
    ]) {
      assert.deepEqual(
        DatabricksAuthOptionsSchema.parse({ preferAuthType: input }).preferAuthType,
        expected,
      );
    }
    for (const input of [
      "unknown",
      ["pat", "unknown"],
      false,
      {},
      null,
      "",
      [""],
      [1],
      ["pat", false],
      [["pat"]],
    ]) {
      assert.equal(DatabricksAuthOptionsSchema.safeParse({ preferAuthType: input }).success, false);
    }
    assert.equal(DatabricksAuthOptionsSchema.safeParse({ unknown: true }).success, false);
  });

  it("projects the stored token contract without exposing the refresh token", () => {
    const stored = TokenSchema.parse({
      accessToken: "access",
      tokenType: "Bearer",
      refreshToken: "private-refresh",
      expiry: "2099-01-01T00:00:00Z",
      scopes: ["all-apis"],
    });
    const published = AccessTokenSchema.parse(stored);
    assert.deepEqual(published, publicToken(stored));
    assert.equal("refreshToken" in published, false);
    published.scopes.push("additional");
    assert.deepEqual(stored.scopes, ["all-apis"]);
  });

  it("rejects invalid token fields while allowing providers without an expiry", () => {
    assert.deepEqual(
      AccessTokenSchema.parse({ accessToken: "opaque", tokenType: "Bearer", scopes: [] }),
      { accessToken: "opaque", tokenType: "Bearer", scopes: [] },
    );
    assert.equal(
      AccessTokenSchema.safeParse({ accessToken: "access", tokenType: "Bearer", scopes: [1] })
        .success,
      false,
    );
  });
});
