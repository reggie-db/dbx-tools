import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  LakebaseCredentialsOptionsSchema,
  LakebaseConnectionRequestSchema,
  LakebaseConnectionResponseSchema,
} from "../index.ts";

describe("Lakebase credential contracts", () => {
  it("requires an explicit nonempty token-file path without extra options", () => {
    for (const value of [undefined, null, {}, { bearerTokenFile: " " }, { bearerTokenFile: 1 }]) {
      assert.equal(LakebaseCredentialsOptionsSchema.safeParse(value).success, false);
    }
    assert.deepEqual(
      LakebaseCredentialsOptionsSchema.parse({ bearerTokenFile: " /broker.token " }),
      { bearerTokenFile: "/broker.token" },
    );
    assert.equal(
      LakebaseCredentialsOptionsSchema.safeParse({
        bearerTokenFile: "/broker.token",
        allowLoopback: true,
      }).success,
      false,
    );
  });

  it("accepts only absent or empty request bodies without coercion", () => {
    assert.equal(LakebaseConnectionRequestSchema.parse(undefined), undefined);
    assert.deepEqual(LakebaseConnectionRequestSchema.parse({}), {});
    for (const value of [null, [], "", 1, { user: "other" }, { endpoint: "other" }]) {
      assert.equal(LakebaseConnectionRequestSchema.safeParse(value).success, false);
    }
  });

  it("validates the full connection without coercing fields or inventing expiry", () => {
    // Assemble the credentialed URI at runtime so no connection string literal trips secret scanning.
    const uri = new URL("postgresql://ep.example.com:5432/app?sslmode=verify-full");
    uri.username = "app-identity";
    uri.password = " password ";
    const connection = {
      host: "ep.example.com",
      port: 5432,
      database: "app",
      user: "app-identity",
      password: " password ",
      sslmode: "verify-full",
      uri: uri.toString(),
    };
    assert.deepEqual(LakebaseConnectionResponseSchema.parse(connection), connection);
    for (const password of [undefined, null, "", " ", 1, {}, () => "password"]) {
      assert.equal(
        LakebaseConnectionResponseSchema.safeParse({ ...connection, password }).success,
        false,
      );
    }
    assert.equal(
      LakebaseConnectionResponseSchema.safeParse({ ...connection, expiresAt: 1 }).success,
      false,
    );
    assert.equal(
      LakebaseConnectionResponseSchema.safeParse({ ...connection, port: "5432" }).success,
      false,
    );
  });
});
