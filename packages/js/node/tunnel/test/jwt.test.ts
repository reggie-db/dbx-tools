import { setSystemTime, spyOn } from "bun:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { IncomingMessage } from "node:http";
import { Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { configUtils } from "@dbx-tools/core";
import { SESSION_COOKIE_NAME } from "@dbx-tools/shared-auth";
import { ACCESS_TOKEN_HEADER, USER_EMAIL_HEADER, USER_ID_HEADER } from "@dbx-tools/shared-core";
import { CompactSign, SignJWT, UnsecuredJWT } from "jose";
import {
  AuthGateConfigSchema,
  gateApi,
  gateRequest,
  resolveAuthGateConfig,
  resolveJwtVerifier,
} from "../index.ts";

const SECRET_NAME = "TUNNEL_TEST_MACHINE_KEY";
const SCOPED_SECRET_NAME = configUtils.name(SECRET_NAME);
const SECRET = randomBytes(32).toString("base64url");
const KEY = new TextEncoder().encode(SECRET);
const PUBLIC_DOMAIN = "jwt.tunnels.example.com";
const JWT_CONFIG = { jwtSecretName: SECRET_NAME, publicDomains: [] };
const FUTURE = 4_102_444_800;
const ENV_KEYS = [
  SECRET_NAME,
  SCOPED_SECRET_NAME,
  "TUNNEL_JWT_SECRET_NAME",
  "DBX_TOOLS_TUNNEL_JWT_SECRET_NAME",
  "DBX_TOOLS_CONFIG_BUNDLE",
  "DBX_TOOLS_CONFIG_DOTENV",
  "DBX_TOOLS_CONFIG_APP",
  "TUNNEL_INSECURE",
  "DATABRICKS_CONFIG_PROFILE",
  "DATABRICKS_PROFILE",
] as const;
let saved: Record<string, string | undefined>;
const signingKeys = new Map<string, string>();
const secretLookups: Parameters<typeof configUtils.resolveValueAsync>[] = [];
let restoreLookup: () => void = () => undefined;

beforeEach(() => {
  signingKeys.clear();
  secretLookups.length = 0;
  const lookup = spyOn(configUtils, "resolveValueAsync").mockImplementation(
    async (name, options) => {
      assert.equal(options?.sources, "secret");
      secretLookups.push([name, options]);
      return signingKeys.get(options?.secretScope ? `${options.secretScope}/${name}` : name);
    },
  );
  restoreLookup = () => lookup.mockRestore();
  setSystemTime(new Date("2026-01-01T00:00:00Z"));
  saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  for (const key of ENV_KEYS) delete process.env[key];
  process.env.DBX_TOOLS_CONFIG_BUNDLE = "false";
  process.env.DBX_TOOLS_CONFIG_DOTENV = "false";
  process.env.DBX_TOOLS_CONFIG_APP = "false";
});

afterEach(() => {
  restoreLookup();
  setSystemTime();
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function request(authorization?: string, host = PUBLIC_DOMAIN, path = "/api/private") {
  const req = new IncomingMessage(new Socket());
  req.url = path;
  req.method = "GET";
  req.headers = {
    host,
    ...(authorization === undefined ? {} : { authorization }),
    [ACCESS_TOKEN_HEADER]: "spoofed-access",
    [USER_ID_HEADER]: "spoofed-user",
    [USER_EMAIL_HEADER]: "spoofed@example.com",
    "x-forwarded-preferred-username": "spoofed",
    cookie: `${SESSION_COOKIE_NAME}=gate-cookie; application=kept`,
  };
  return req;
}

describe("named JWT signing key", () => {
  it("is optional and resolves the option through configUtils with flag precedence", async () => {
    assert.equal(resolveAuthGateConfig({}).jwtSecretName, undefined);
    assert.equal(await resolveJwtVerifier({ publicDomains: [] }), undefined);
    process.env.TUNNEL_JWT_SECRET_NAME = "unscoped";
    process.env.DBX_TOOLS_TUNNEL_JWT_SECRET_NAME = SECRET_NAME;
    assert.equal(resolveAuthGateConfig({}).jwtSecretName, SECRET_NAME);
    assert.equal(resolveAuthGateConfig({ jwtSecretName: "explicit" }).jwtSecretName, "explicit");
    assert.equal(AuthGateConfigSchema.safeParse({ jwtSecretName: "" }).success, false);
    assert.throws(() => resolveAuthGateConfig({ jwtSecretName: " " }));
  });

  it("reads only the secret source even when matching environment values exist", async () => {
    signingKeys.set(SECRET_NAME, SECRET);
    process.env[SECRET_NAME] = randomBytes(32).toString("base64url");
    process.env[SCOPED_SECRET_NAME] = randomBytes(32).toString("base64url");
    const token = await new SignJWT({ exp: FUTURE }).setProtectedHeader({ alg: "HS256" }).sign(KEY);
    assert.equal(await (await resolveJwtVerifier(JWT_CONFIG))!(token), true);
    assert.deepEqual(secretLookups, [[SECRET_NAME, { sources: "secret" }]]);
  });

  it("uses the tunnel subdomain as secretScope, including URL and alternate-domain forms", async () => {
    signingKeys.set(`jwt/${SECRET_NAME}`, SECRET);
    for (const publicDomain of [PUBLIC_DOMAIN, `https://${PUBLIC_DOMAIN}:8443/path`]) {
      await resolveJwtVerifier({ ...JWT_CONFIG, publicDomain });
    }
    await resolveJwtVerifier({ ...JWT_CONFIG, publicDomains: [PUBLIC_DOMAIN] });
    assert.deepEqual(
      secretLookups,
      Array.from({ length: 3 }, () => [SECRET_NAME, { sources: "secret", secretScope: "jwt" }]),
    );
  });

  it("leaves JWT bypass disabled when neither the subdomain nor default scope has a key", async () => {
    assert.equal(
      await resolveJwtVerifier({ ...JWT_CONFIG, publicDomain: PUBLIC_DOMAIN }),
      undefined,
    );
    assert.deepEqual(secretLookups, [
      [SECRET_NAME, { sources: "secret", secretScope: "jwt" }],
      [SECRET_NAME, { sources: "secret" }],
    ]);
    secretLookups.length = 0;
    assert.equal(await resolveJwtVerifier(JWT_CONFIG), undefined);
    assert.deepEqual(secretLookups, [[SECRET_NAME, { sources: "secret" }]]);
  });

  it("falls back to the default scope only when the subdomain has no key", async () => {
    const defaultSecret = randomBytes(32).toString("base64url");
    signingKeys.set(SECRET_NAME, defaultSecret);
    const defaultToken = await new SignJWT({ exp: FUTURE })
      .setProtectedHeader({ alg: "HS256" })
      .sign(new TextEncoder().encode(defaultSecret));
    const config = { ...JWT_CONFIG, publicDomain: PUBLIC_DOMAIN };
    const fallback = (await resolveJwtVerifier(config))!;
    assert.equal(await fallback(defaultToken), true);
    assert.deepEqual(secretLookups, [
      [SECRET_NAME, { sources: "secret", secretScope: "jwt" }],
      [SECRET_NAME, { sources: "secret" }],
    ]);
    secretLookups.length = 0;
    signingKeys.set(`jwt/${SECRET_NAME}`, SECRET);
    const scoped = (await resolveJwtVerifier(config))!;
    assert.equal(await scoped(defaultToken), false);
    assert.deepEqual(secretLookups, [[SECRET_NAME, { sources: "secret", secretScope: "jwt" }]]);
  });

  it("throws on short keys and does not include key material in errors", async () => {
    signingKeys.set(SECRET_NAME, "too-short");
    await assert.rejects(
      resolveJwtVerifier(JWT_CONFIG),
      (error: unknown) =>
        error instanceof Error &&
        error.message.includes("at least 32") &&
        !error.message.includes("too-short"),
    );
  });

  it("reads only Databricks signing keys and disables JWT bypass when all lookups are unavailable", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tunnel-databricks-jwt-"));
    try {
      await writeFile(join(directory, "package.json"), '{"name":"MachineTests"}');
      const token = await new SignJWT({ exp: FUTURE })
        .setProtectedHeader({ alg: "HS256" })
        .sign(KEY);
      const env = { ...process.env };
      for (const name of Object.keys(env)) {
        if (/^(DATABRICKS_|DBX_TOOLS_|SIGNING_KEY$|CONFIG_SECRET_SCOPE$)/.test(name)) {
          delete env[name];
        }
      }
      // Resolve the temporary application's scope, not the parent Bun script's package.
      delete env.npm_config_local_prefix;
      delete env.npm_package_json;
      delete env.npm_package_name;
      Object.assign(env, {
        DATABRICKS_HOST: "https://example.cloud.databricks.com",
        DATABRICKS_TOKEN: "test-token",
        DATABRICKS_AUTH_TYPE: "pat",
        DATABRICKS_CONFIG_FILE: join(directory, "no-profiles"),
        DBX_TOOLS_CONFIG_BUNDLE: "false",
        SIGNING_KEY: SECRET,
        TEST_SIGNING_KEY: SECRET,
        TEST_JWT: token,
      });
      const result = spawnSync(
        process.execPath,
        [
          "--no-env-file",
          "--eval",
          `
        import { resolveJwtVerifier } from ${JSON.stringify(new URL("../src/auth.ts", import.meta.url).href)};
        let expectedScope = "machine-tests";
        globalThis.fetch = async (input, init) => {
          const url = new URL(input);
          if (url.origin !== "https://example.cloud.databricks.com" || url.pathname !== "/api/2.0/secrets/get") throw new Error("Unexpected request");
          if (new Headers(init.headers).get("authorization") !== "Bearer test-token") throw new Error("Missing workspace credentials");
          if (url.searchParams.get("scope") !== expectedScope) throw new Error("Unexpected scope");
          if (url.searchParams.get("key") !== "signing_key") return Response.json({error_code: "RESOURCE_DOES_NOT_EXIST"}, {status: 404});
          return Response.json({ value: Buffer.from(process.env.TEST_SIGNING_KEY).toString("base64") });
        };
        const verify = await resolveJwtVerifier({ jwtSecretName: "SIGNING_KEY", publicDomains: [] });
        console.log(await verify(process.env.TEST_JWT));
        expectedScope = "subdomain";
        process.env.DBX_TOOLS_CONFIG_SECRET_SCOPE = "different-scope";
        const config = {
          jwtSecretName: "SIGNING_KEY",
          publicDomain: "subdomain.tunnels.example.com",
          publicDomains: [],
        };
        console.log(await (await resolveJwtVerifier(config))(process.env.TEST_JWT));
        for (const failure of ["permission", "offline"]) {
          globalThis.fetch = async () => {
            if (failure === "offline") throw new TypeError("private-value");
            return new Response("private-value", { status: 403 });
          };
          if (await resolveJwtVerifier(config) !== undefined) throw new Error("Unavailable signing key enabled JWT bypass");
        }
      `,
        ],
        { cwd: directory, env, encoding: "utf8" },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout.trim(), "true\ntrue");
      assert.equal(result.stdout.includes(SECRET), false);
      assert.equal(result.stderr.includes(SECRET), false);
      assert.equal(result.stderr.includes("private-value"), false);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("uses configUtils dotenv fallbacks for the option, but not for the key value", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tunnel-jwt-config-"));
    const cwd = process.cwd();
    try {
      await writeFile(
        join(directory, ".env"),
        `TUNNEL_JWT_SECRET_NAME=${SECRET_NAME}\n${SCOPED_SECRET_NAME}=not-the-key\n`,
      );
      process.chdir(directory);
      process.env.DBX_TOOLS_CONFIG_DOTENV = "true";
      const config = resolveAuthGateConfig({});
      assert.equal(config.jwtSecretName, SECRET_NAME);
      signingKeys.set(SECRET_NAME, SECRET);
      const token = await new SignJWT({ exp: FUTURE })
        .setProtectedHeader({ alg: "HS256" })
        .sign(KEY);
      assert.equal(await (await resolveJwtVerifier(config))!(token), true);
      // A local value cannot override the Databricks secret.
      process.env[SECRET_NAME] = randomBytes(32).toString("base64url");
      assert.equal(await (await resolveJwtVerifier(config))!(token), true);
    } finally {
      process.chdir(cwd);
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("rejects insecure mode when a named key is configured", () => {
    assert.throws(
      () => resolveAuthGateConfig({ jwtSecretName: SECRET_NAME, insecure: true }),
      /cannot be combined/,
    );
  });

  it("keeps the key in the verifier closure, outside serializable configuration", async () => {
    signingKeys.set(SECRET_NAME, SECRET);
    const resolved = resolveAuthGateConfig({ jwtSecretName: SECRET_NAME });
    const verify = (await resolveJwtVerifier(resolved))!;
    signingKeys.delete(SECRET_NAME);
    const token = await new SignJWT({ exp: FUTURE }).setProtectedHeader({ alg: "HS256" }).sign(KEY);
    assert.equal(await verify(token), true);
    assert.equal(JSON.stringify(resolved).includes(SECRET), false);
    assert.equal(JSON.stringify(gateApi(new Map(), verify)).includes(SECRET), false);
  });
});

describe("JWT verification and request gate", () => {
  it("accepts only signed HS256 tokens with a valid expiration and not-before claim", async () => {
    signingKeys.set(SECRET_NAME, SECRET);
    const verify = (await resolveJwtVerifier(JWT_CONFIG))!;
    const valid = await new SignJWT({ exp: FUTURE }).setProtectedHeader({ alg: "HS256" }).sign(KEY);
    const invalid = await Promise.all([
      new SignJWT({ exp: FUTURE }).setProtectedHeader({ alg: "HS256" }).sign(randomBytes(32)),
      new SignJWT({ exp: 1 }).setProtectedHeader({ alg: "HS256" }).sign(KEY),
      new SignJWT({}).setProtectedHeader({ alg: "HS256" }).sign(KEY),
      new SignJWT({ exp: FUTURE, nbf: FUTURE }).setProtectedHeader({ alg: "HS256" }).sign(KEY),
      new SignJWT({ exp: FUTURE }).setProtectedHeader({ alg: "HS384" }).sign(KEY),
      new CompactSign(new TextEncoder().encode('{"exp":"invalid"}'))
        .setProtectedHeader({ alg: "HS256" })
        .sign(KEY),
    ]);
    invalid.push(
      new UnsecuredJWT({ exp: FUTURE }).encode(),
      "malformed",
      `${valid.split(".").slice(0, 2).join(".")}.invalid-signature`,
    );
    assert.equal(await verify(valid), true);
    for (const token of invalid) assert.equal(await verify(token), false);
  });

  it("bypasses login per request, consumes the token, and still strips spoofed identity", async () => {
    signingKeys.set(SECRET_NAME, SECRET);
    const token = await new SignJWT({ exp: FUTURE, email: "claimed@example.com", sub: "claimed" })
      .setProtectedHeader({ alg: "HS256" })
      .sign(KEY);
    let sessionCalls = 0;
    const gate = {
      ...gateApi(new Map(), await resolveJwtVerifier(JWT_CONFIG)),
      session: async () => {
        sessionCalls++;
        return undefined;
      },
    };
    const options = { gate, publicDomain: PUBLIC_DOMAIN, forwardHeaders: ["x-*"] };
    const req = request(`bEaReR ${token}`);
    assert.equal(await gateRequest(req, options), "allow");
    assert.equal(sessionCalls, 0);
    assert.equal(req.headers.authorization, undefined);
    for (const name of [ACCESS_TOKEN_HEADER, USER_ID_HEADER, USER_EMAIL_HEADER]) {
      assert.equal(req.headers[name], undefined);
    }
    assert.equal(req.headers["x-forwarded-preferred-username"], undefined);
    assert.equal(req.headers.cookie, "application=kept");
    assert.equal(await gateRequest(request(), options), "deny");
    assert.equal(await gateRequest(request("Bearer invalid"), options), "deny");
    assert.equal(await gateRequest(request(`Basic ${token}`), options), "deny");
    assert.equal(await gateRequest(request(`Bearer ${token}, other`), options), "deny");
    assert.equal(sessionCalls, 4);
    assert.equal(
      await gateRequest(request(`Bearer ${token}`), { ...options, gate: gateApi(new Map()) }),
      "deny",
    );
  });

  it("preserves session fallback and leaves non-tunnel traffic unchanged", async () => {
    signingKeys.set(SECRET_NAME, SECRET);
    const gate = {
      ...gateApi(new Map(), await resolveJwtVerifier(JWT_CONFIG)),
      session: async () => "user@example.com",
    };
    const req = request("Bearer invalid");
    assert.equal(await gateRequest(req, { gate, publicDomain: PUBLIC_DOMAIN }), "allow");
    assert.equal(req.headers[USER_EMAIL_HEADER], "user@example.com");
    assert.equal(req.headers.authorization, "Bearer invalid");
    const local = request("Bearer invalid", "localhost");
    assert.equal(await gateRequest(local, { gate, publicDomain: PUBLIC_DOMAIN }), "pass");
    assert.equal(local.headers.authorization, "Bearer invalid");
    assert.equal(local.headers[ACCESS_TOKEN_HEADER], "spoofed-access");
  });
});
