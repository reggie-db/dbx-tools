import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { projectUtils } from "@dbx-tools/core";
import { defaultBrandContext } from "@dbx-tools/shared-core";

import { looksLikeEmail, matchesAllowlist } from "../src/allowlist.ts";
import {
  AuthGateConfigSchema,
  ResolvedAuthGateConfigSchema,
  resolveAuthGateConfig,
} from "../src/auth.ts";
import {
  codeEmailHtmlBody,
  codeEmailPreview,
  codeEmailSubject,
  codeEmailTextBody,
  expiresIn,
} from "../src/code-email.ts";
import { KEY_TTL_SECONDS } from "../src/signing-key.ts";

describe("allowlist", () => {
  it("matches domain shortcut, glob, and regex patterns", () => {
    assert.equal(matchesAllowlist("a@example.com", ["example.com"]), true);
    assert.equal(matchesAllowlist("a@example.com", ["@example.com"]), true);
    assert.equal(matchesAllowlist("xyz+demo@databricks.com", ["databricks.com"]), true);
    assert.equal(matchesAllowlist("bot@ci.example.com", ["*.example.com"]), true);
    assert.equal(matchesAllowlist("Ada@Example.com", ["/@example\\.com$/"]), true);
    assert.equal(matchesAllowlist("x@evil.com", ["example.com"]), false);
    assert.equal(matchesAllowlist("a@example.com", []), false);
    assert.equal(looksLikeEmail("a@b.com"), true);
    assert.equal(looksLikeEmail("nope"), false);
  });
});

describe("gate config and email copy", () => {
  it("composes storage policy and preserves list input, coercion, and strict validation", () => {
    const parsed = AuthGateConfigSchema.parse({
      allow: "example.com, admin@example.net",
      storage: "sqlite",
      sqlitePath: " ./fixture.sqlite ",
      sessionTtlSeconds: "120",
    });
    assert.deepEqual(parsed.allow, ["example.com", "admin@example.net"]);
    assert.equal(parsed.sqlitePath, "./fixture.sqlite");
    assert.equal(parsed.sessionTtlSeconds, 120);
    assert.equal(AuthGateConfigSchema.safeParse({ storage: "unknown" }).success, false);
    assert.equal(AuthGateConfigSchema.safeParse({ maxAttempts: 0 }).success, false);
    assert.equal(AuthGateConfigSchema.safeParse({ passkeys: "false" }).success, false);
    assert.equal(AuthGateConfigSchema.safeParse({ unexpected: true }).success, false);
    const resolved = resolveAuthGateConfig(parsed);
    assert.deepEqual(ResolvedAuthGateConfigSchema.parse(resolved), resolved);
  });

  it("uses shared brand and conventional OTP wording", () => {
    const resolved = resolveAuthGateConfig({});
    assert.equal(resolved.brandName, defaultBrandContext.name);
    assert.equal(resolved.passkeys, true);
    assert.equal(resolved.passkeyNamePrefix, projectUtils.name());
    assert.equal(resolved.subject, "Your verification code");
    assert.equal(resolved.message, "Your verification code is:");
    assert.equal(resolved.sessionTtlSeconds, KEY_TTL_SECONDS);
    assert.equal(resolved.logoutRedirectPath, "/");
  });

  it("can disable passkeys through config or environment", () => {
    assert.equal(resolveAuthGateConfig({ passkeys: false }).passkeys, false);
    const previous = process.env.TUNNEL_AUTH_PASSKEYS;
    try {
      process.env.TUNNEL_AUTH_PASSKEYS = "false";
      assert.equal(resolveAuthGateConfig({}).passkeys, false);
      assert.equal(resolveAuthGateConfig({ passkeys: true }).passkeys, true);
    } finally {
      if (previous === undefined) delete process.env.TUNNEL_AUTH_PASSKEYS;
      else process.env.TUNNEL_AUTH_PASSKEYS = previous;
    }
  });

  it("resolves a durable authentication schema from config or the canonical environment key", () => {
    const previous = process.env.TUNNEL_AUTH_SCHEMA;
    try {
      process.env.TUNNEL_AUTH_SCHEMA = "env_auth";
      assert.equal(resolveAuthGateConfig({}).schemaName, "env_auth");
      assert.equal(resolveAuthGateConfig({ schemaName: "app_auth" }).schemaName, "app_auth");
    } finally {
      if (previous === undefined) delete process.env.TUNNEL_AUTH_SCHEMA;
      else process.env.TUNNEL_AUTH_SCHEMA = previous;
    }
  });

  it("accepts a separate passkey display-name prefix", () => {
    assert.equal(
      resolveAuthGateConfig({
        brandName: "Acme App",
        passkeyNamePrefix: "Acme Passkey",
      }).passkeyNamePrefix,
      "Acme Passkey",
    );
  });

  it("accepts only same-origin logout redirect paths", () => {
    assert.equal(
      resolveAuthGateConfig({ logoutRedirectPath: "/signed-out" }).logoutRedirectPath,
      "/signed-out",
    );
    assert.equal(
      resolveAuthGateConfig({ logoutRedirectPath: "https://example.com" }).logoutRedirectPath,
      "/",
    );
    assert.equal(
      resolveAuthGateConfig({ logoutRedirectPath: "//example.com" }).logoutRedirectPath,
      "/",
    );
  });

  it("keeps code copy recognizable and expiry accurate", () => {
    assert.equal(expiresIn(600), "10 minutes");
    assert.equal(expiresIn(90), "90 seconds");
    assert.match(codeEmailSubject("123456", "Your verification code"), /123456/);
    const copy = { message: "Code:", codeTtlSeconds: 600 };
    assert.match(codeEmailPreview("123456", copy), /123456/);
    assert.match(codeEmailTextBody("123456", copy), /10 minutes/);
    assert.match(codeEmailHtmlBody("123456", copy), /123456/);
  });
});
