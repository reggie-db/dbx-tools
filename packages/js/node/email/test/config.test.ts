import assert from "node:assert/strict";
import { resolve } from "node:path";
import { beforeEach, describe, it } from "node:test";
import { getPluginManifest } from "@databricks/appkit";
import { defaultEmailBrand } from "@dbx-tools/shared-email-template";
import { z } from "zod";
import {
  DEFAULT_SMTP_PORT,
  EMAIL_CONFIG_SCHEMA,
  EmailPluginOptionsSchema,
  IMPLICIT_TLS_SMTP_PORT,
  resolveEmailConfig,
} from "../src/config.ts";

/** Every env var {@link resolveEmailConfig} reads, cleared between cases. */
const ENV_KEYS = [
  "SMTP_HOST",
  "SMTP_PORT",
  "SMTP_SECURE",
  "SMTP_USER",
  "SMTP_PASSWORD",
  "EMAIL_DOMAIN",
  "EMAIL_FROM",
  "EMAIL_SYSTEM_FROM",
  "EMAIL_ALLOWED_SENDERS",
  "EMAIL_SENDER_POLICY",
  "EMAIL_OUTBOX_MODE",
  "EMAIL_OUTBOX_DIR",
] as const;

const SMTP_CREDENTIALS = {
  host: "smtp.example.com",
  user: "apikey",
  password: "secret",
} as const;

beforeEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
});

describe("resolveEmailConfig modes", () => {
  it("refuses to resolve with neither SMTP credentials nor an outbox opt-in", () => {
    assert.throws(() => resolveEmailConfig(), /SMTP connection not configured/);
  });

  it("names the missing env vars for a partial SMTP configuration", () => {
    assert.throws(
      () => resolveEmailConfig({ smtp: { host: "smtp.example.com" } }),
      /Missing required environment variables: SMTP_USER, SMTP_PASSWORD/,
    );
  });

  it("refuses SMTP with no sender source to derive a From from", () => {
    assert.throws(() => resolveEmailConfig({ smtp: SMTP_CREDENTIALS }), /Email sender source/);
  });

  it("resolves SMTP mode with the default port and STARTTLS", () => {
    const config = resolveEmailConfig({
      smtp: SMTP_CREDENTIALS,
      domain: "mail.example.com",
    });
    assert.equal(config.mode, "smtp");
    assert.equal(config.port, DEFAULT_SMTP_PORT);
    assert.equal(config.secure, false);
    assert.deepEqual(config.auth, { user: "apikey", pass: "secret" });
    assert.equal(config.brand, defaultEmailBrand);
  });

  it("turns on TLS-on-connect for the implicit-TLS port", () => {
    const config = resolveEmailConfig({
      smtp: { ...SMTP_CREDENTIALS, port: IMPLICIT_TLS_SMTP_PORT },
      domain: "mail.example.com",
    });
    assert.equal(config.mode, "smtp");
    assert.equal(config.secure, true);
  });

  it("prefers explicit config over the matching env var", () => {
    process.env.SMTP_HOST = "env.example.com";
    process.env.SMTP_PORT = "2525";
    process.env.SMTP_USER = "envuser";
    process.env.SMTP_PASSWORD = "envpass";
    process.env.EMAIL_DOMAIN = "env.example.com";
    const config = resolveEmailConfig({
      smtp: SMTP_CREDENTIALS,
      domain: "mail.example.com",
    });
    assert.equal(config.mode, "smtp");
    assert.equal(config.host, "smtp.example.com");
    assert.equal(config.domain, "mail.example.com");
    // The port has no explicit value, so the env var still wins over the default.
    assert.equal(config.port, 2525);
  });

  it("resolves outbox mode to an absolute directory when opted in", () => {
    process.env.EMAIL_OUTBOX_MODE = "1";
    const config = resolveEmailConfig({ outDir: "tmp/email-outbox" });
    assert.equal(config.mode, "file");
    assert.equal(config.mode === "file" && config.outDir, resolve("tmp/email-outbox"));
  });

  it("keeps a sender source optional in outbox mode", () => {
    process.env.EMAIL_OUTBOX_MODE = "1";
    const config = resolveEmailConfig();
    assert.equal(config.mode, "file");
    assert.equal(config.domain, undefined);
    assert.equal(config.from, undefined);
  });
});

describe("resolveEmailConfig sender policy", () => {
  it("defaults to allowlist and narrows an empty list to the configured domain", () => {
    const config = resolveEmailConfig({ smtp: SMTP_CREDENTIALS, domain: "mail.example.com" });
    assert.equal(config.senderPolicy, "allowlist");
    assert.deepEqual(config.allowedSenders, ["*@mail.example.com"]);
  });

  it("narrows an empty list to a fixed From when that is the sender source", () => {
    const config = resolveEmailConfig({ smtp: SMTP_CREDENTIALS, from: "Alerts@Example.com" });
    assert.deepEqual(config.allowedSenders, ["alerts@example.com"]);
  });

  it("includes both patterns when both sender sources are configured", () => {
    const config = resolveEmailConfig({
      smtp: SMTP_CREDENTIALS,
      from: "alerts@example.com",
      domain: "mail.example.com",
    });
    assert.deepEqual(config.allowedSenders, ["alerts@example.com", "*@mail.example.com"]);
  });

  it("leaves the list empty under the named unrestricted policy", () => {
    const config = resolveEmailConfig({
      smtp: SMTP_CREDENTIALS,
      domain: "mail.example.com",
      senderPolicy: "unrestricted",
    });
    assert.equal(config.senderPolicy, "unrestricted");
    assert.deepEqual(config.allowedSenders, []);
  });

  it("reads the policy from EMAIL_SENDER_POLICY", () => {
    process.env.EMAIL_SENDER_POLICY = "unrestricted";
    const config = resolveEmailConfig({ smtp: SMTP_CREDENTIALS, domain: "mail.example.com" });
    assert.equal(config.senderPolicy, "unrestricted");
  });

  it("rejects an unrecognized policy", () => {
    assert.throws(
      () =>
        Reflect.apply(resolveEmailConfig, undefined, [
          { smtp: SMTP_CREDENTIALS, domain: "d.com", senderPolicy: "open" },
        ]),
      /Invalid senderPolicy from explicit option/,
    );
    process.env.EMAIL_SENDER_POLICY = "open";
    assert.throws(
      () => resolveEmailConfig({ smtp: SMTP_CREDENTIALS, domain: "d.com" }),
      /Invalid senderPolicy from EMAIL_SENDER_POLICY \(env\)/,
    );
    process.env.EMAIL_SENDER_POLICY = " Unrestricted ";
    assert.equal(
      resolveEmailConfig({ smtp: SMTP_CREDENTIALS, domain: "d.com" }).senderPolicy,
      "unrestricted",
    );
  });

  it("keeps an explicit allow-list instead of the implied one", () => {
    const config = resolveEmailConfig({
      smtp: SMTP_CREDENTIALS,
      domain: "mail.example.com",
      allowedSenders: "Alerts@Example.com, *@other.example.com",
    });
    assert.deepEqual(config.allowedSenders, ["alerts@example.com", "*@other.example.com"]);
  });

  it("reads an explicit allow-list from EMAIL_ALLOWED_SENDERS", () => {
    process.env.EMAIL_OUTBOX_MODE = "1";
    process.env.EMAIL_ALLOWED_SENDERS = "a@x.com b@x.com";
    assert.deepEqual(resolveEmailConfig().allowedSenders, ["a@x.com", "b@x.com"]);
  });

  it("permits a system sender the domain pattern does not already cover", () => {
    // Otherwise the policy describing the app's own senders denies its own
    // sign-in mail.
    const config = resolveEmailConfig({
      smtp: SMTP_CREDENTIALS,
      domain: "mail.example.com",
      systemFrom: "no-reply@other.example.com",
    });
    assert.deepEqual(config.allowedSenders, ["*@mail.example.com", "no-reply@other.example.com"]);
  });
});

describe("email configuration boundary", () => {
  it("publishes the complete input schema through native plugin discovery", async () => {
    const { EmailPlugin } = await import("../index.ts");
    assert.deepEqual(getPluginManifest(EmailPlugin).config?.schema, EMAIL_CONFIG_SCHEMA);
  });

  it("generates the manifest from the accepted input contract", () => {
    assert.deepEqual(
      EMAIL_CONFIG_SCHEMA,
      z.toJSONSchema(EmailPluginOptionsSchema, { target: "draft-07", io: "input" }),
    );
    const input = EmailPluginOptionsSchema.parse({
      smtp: { host: "smtp.example.com", extra: "ignored" },
      allowedSenders: ["A@Example.com", "*@other.example.com"],
      brand: { accent: "#123456", fontFamily: "Arial", monoFontFamily: "Courier New" },
      name: "renamed-plugin",
      telemetry: { traces: true },
    });
    assert.deepEqual(input.smtp, { host: "smtp.example.com", port: DEFAULT_SMTP_PORT });
    assert.equal(input.senderPolicy, "allowlist");
    assert.equal(input.brand?.monoFontFamily, "Courier New");
    assert.equal("telemetry" in input, false);
    assert.equal("name" in input, false);
    const allowed = EMAIL_CONFIG_SCHEMA.properties?.allowedSenders;
    assert.ok(allowed && typeof allowed !== "boolean");
    assert.deepEqual(
      allowed.anyOf?.map((option) => typeof option !== "boolean" && option.type),
      ["string", "array"],
    );
  });

  it("rejects malformed serialized options at the resolver boundary", () => {
    process.env.EMAIL_OUTBOX_MODE = "1";
    for (const invalid of [
      { smtp: { host: 123 } },
      { smtp: { port: "587" } },
      { smtp: { secure: "false" } },
      { allowedSenders: ["allowed@example.com", 7] },
      { brand: { accent: "#123456" } },
      { brand: { accent: "#123456", fontFamily: "Arial", monoFontFamily: 7 } },
    ]) {
      assert.throws(
        () => Reflect.apply(resolveEmailConfig, undefined, [invalid]),
        /Invalid (smtp|allowedSenders|brand) from explicit option/,
      );
    }
  });

  it("preserves environment fallback until resolution and normalizes sender arrays", () => {
    process.env.EMAIL_OUTBOX_MODE = "1";
    process.env.EMAIL_SENDER_POLICY = "unrestricted";
    process.env.EMAIL_ALLOWED_SENDERS = "env@example.com";
    process.env.SMTP_SECURE = "true";
    const fromEnvironment = resolveEmailConfig({ name: "email-renamed" });
    assert.equal(fromEnvironment.senderPolicy, "unrestricted");
    assert.deepEqual(fromEnvironment.allowedSenders, ["env@example.com"]);
    const configured = resolveEmailConfig({
      senderPolicy: "allowlist",
      allowedSenders: ["A@Example.com", "*@Other.Example.com"],
      brand: { accent: "#123456", fontFamily: "Arial", monoFontFamily: "Courier New" },
    });
    assert.equal(configured.senderPolicy, "allowlist");
    assert.deepEqual(configured.allowedSenders, ["a@example.com", "*@other.example.com"]);
    assert.equal(configured.brand.monoFontFamily, "Courier New");
    const smtp = resolveEmailConfig({
      smtp: { ...SMTP_CREDENTIALS, secure: false },
      domain: "example.com",
    });
    assert.equal(smtp.mode, "smtp");
    assert.equal(smtp.secure, false);
  });

  it("reads SMTP_PORT when unset and rejects an invalid explicit port", () => {
    process.env.SMTP_PORT = "2525";
    const config = resolveEmailConfig({ smtp: SMTP_CREDENTIALS, domain: "example.com" });
    assert.equal(config.mode, "smtp");
    assert.equal(config.port, 2525);
    assert.throws(
      () => resolveEmailConfig({ smtp: { ...SMTP_CREDENTIALS, port: 0 }, domain: "example.com" }),
      /Invalid smtp from explicit option: Too small/,
    );
    process.env.SMTP_PORT = "smtp";
    assert.throws(
      () => resolveEmailConfig({ smtp: SMTP_CREDENTIALS, domain: "example.com" }),
      /Invalid port from SMTP_PORT \(env\)/,
    );
  });
});

describe("resolveEmailConfig sender sources", () => {
  it("needs only a domain - a fixed From is an override, not a requirement", () => {
    const config = resolveEmailConfig({ smtp: SMTP_CREDENTIALS, domain: "mail.example.com" });
    assert.equal(config.from, undefined);
    assert.equal(config.systemFrom, undefined);
  });

  it("accepts a system sender as the ONLY configured source", () => {
    const config = resolveEmailConfig({
      smtp: SMTP_CREDENTIALS,
      systemFrom: "no-reply@example.com",
    });
    assert.equal(config.systemFrom, "no-reply@example.com");
  });

  it("reads the system sender from EMAIL_SYSTEM_FROM", () => {
    process.env.EMAIL_SYSTEM_FROM = "donotreply@example.com";
    process.env.EMAIL_OUTBOX_MODE = "1";
    assert.equal(resolveEmailConfig().systemFrom, "donotreply@example.com");
  });
});
