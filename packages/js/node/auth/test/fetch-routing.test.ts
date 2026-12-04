import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AITR_APP, AWS_WORKSPACE, AZURE_WORKSPACE, PROFILES } from "./fetch-helpers.ts";
import { createCredentialPool } from "../src/fetch/credentials.ts";
import { decide, type Decision } from "../src/fetch/decide.ts";
import {
  DatabricksFetchOptionsSchema,
  IDENTITY_STRIP_HEADERS,
  resolveDatabricksFetchOptions,
  RouteSchema,
} from "../src/fetch/options.ts";
import { classifyUpstream, matchProfile, ProfileMatchError } from "../src/fetch/upstream.ts";

const context = (options: Parameters<typeof resolveDatabricksFetchOptions>[0] = {}) => ({
  options: resolveDatabricksFetchOptions(options),
  profiles: () => PROFILES,
});

function forward(decision: Decision) {
  assert.equal(decision.action, "forward", decision.action === "reject" ? decision.reason : "");
  return decision as Extract<Decision, { action: "forward" }>;
}

describe("config", () => {
  it("defaults to loopback, preserve, and path-host without static routing", () => {
    const options = resolveDatabricksFetchOptions();
    assert.equal(options.listen.host, "127.0.0.1");
    assert.equal(options.listen.port, 8787);
    assert.equal(options.policy, "preserve");
    assert.equal(options.pathHost, true);
    assert.equal(options.subdomain, false);
    assert.equal(options.login, false);
  });

  it("turns path-host off when a static upstream or routes exist", () => {
    assert.equal(resolveDatabricksFetchOptions({ upstream: AITR_APP }).pathHost, false);
    assert.equal(
      resolveDatabricksFetchOptions({ routes: [{ fallback: "http://127.0.0.1:1" }] }).pathHost,
      false,
    );
    assert.equal(
      resolveDatabricksFetchOptions({ upstream: AITR_APP, pathHost: true }).pathHost,
      true,
    );
  });

  it("expands the identity strip preset", () => {
    const options = resolveDatabricksFetchOptions({ strip: ["identity", "X-Extra"] });
    assert.deepEqual(options.strip, [...IDENTITY_STRIP_HEADERS, "x-extra"]);
    assert.deepEqual(resolveDatabricksFetchOptions({ strip: "cookie, x-a" as never }).strip, [
      "cookie",
      "x-a",
    ]);
  });

  it("requires a bearer token off loopback", () => {
    const result = DatabricksFetchOptionsSchema.safeParse({ listen: "0.0.0.0:8787" });
    assert.equal(result.success, false);
    assert.deepEqual(result.error?.issues[0]?.path, ["bearerToken"]);
    assert.equal(
      DatabricksFetchOptionsSchema.safeParse({ listen: "0.0.0.0:8787", bearerToken: "t" }).success,
      true,
    );
  });

  it("requires exactly one of upstream or fallback per route", () => {
    const result = RouteSchema.safeParse({ match: { pathPrefix: "/api/" } });
    assert.equal(result.success, false);
    assert.deepEqual(result.error?.issues[0]?.path, ["upstream"]);
    assert.equal(RouteSchema.safeParse({ upstream: "http://plain.example.com" }).success, false);
  });
});

describe("upstream", () => {
  it("lets host overrides win over built-in classification", () => {
    const upstream = classifyUpstream("https://dbx.internal.example.com/x", [
      { host: "dbx.internal.example.com", kind: "workspace", profile: "prod" },
    ]);
    assert.equal(upstream?.credentialed, true);
    assert.equal(upstream?.profile, "prod");
    assert.equal(classifyUpstream("https://example.com")?.credentialed, false);
  });

  it("matches by static profile, origin, then workspace id", () => {
    const app = classifyUpstream(AITR_APP)!;
    assert.equal(matchProfile(app, { profiles: PROFILES }), "FEVM-AI-TRANSFORMATION");
    assert.equal(matchProfile(classifyUpstream(AWS_WORKSPACE)!, { profiles: PROFILES }), "aws");
    assert.equal(matchProfile(classifyUpstream(AZURE_WORKSPACE)!, { profiles: PROFILES }), "azure");
    assert.equal(matchProfile(app, { staticProfile: "dev", profiles: PROFILES }), "dev");
  });

  it("uses the fallback profile last and to break ties it belongs to", () => {
    const app = classifyUpstream(AITR_APP)!;
    assert.equal(
      matchProfile(app, { profiles: PROFILES, fallbackProfile: "aws" }),
      "FEVM-AI-TRANSFORMATION",
    );
    const unknown = classifyUpstream("https://other-1111111111111111.aws.databricksapps.com")!;
    assert.equal(matchProfile(unknown, { profiles: PROFILES, fallbackProfile: "aws" }), "aws");
    const twins = [...PROFILES, { ...PROFILES[2]!, name: "twin" }];
    assert.equal(matchProfile(app, { profiles: twins, fallbackProfile: "twin" }), "twin");
    assert.throws(
      () => matchProfile(app, { profiles: twins, fallbackProfile: "aws" }),
      ProfileMatchError,
    );
  });

  it("fails closed on ambiguous or unknown upstreams", () => {
    const app = classifyUpstream(AITR_APP)!;
    const twins = [...PROFILES, { ...PROFILES[2]!, name: "twin" }];
    assert.throws(
      () => matchProfile(app, { profiles: twins }),
      (error) =>
        error instanceof ProfileMatchError &&
        error.reason === "ambiguous" &&
        error.candidates.includes("twin"),
    );
    assert.throws(
      () =>
        matchProfile(classifyUpstream("https://other-1111111111111111.aws.databricksapps.com")!, {
          profiles: PROFILES,
        }),
      (error) => error instanceof ProfileMatchError && error.reason === "unmatched",
    );
  });
});

describe("decide", () => {
  it("routes AITR-style prefixes to the app and the rest to a fallback", () => {
    const ctx = context({
      profile: "FEVM-AI-TRANSFORMATION",
      routes: [
        {
          match: { pathPrefix: ["/api/", "/files/"] },
          upstream: AITR_APP,
          policy: "replace",
          strip: ["identity"],
        },
        { fallback: "http://127.0.0.1:8766" },
      ],
    });
    const api = forward(decide(new URL("http://127.0.0.1:8765/api/whoami?x=1"), ctx));
    assert.equal(api.credentialed, true);
    assert.equal(api.target.toString(), `${AITR_APP}/api/whoami?x=1`);
    const page = forward(decide(new URL("http://127.0.0.1:8765/index.html"), ctx));
    assert.equal(page.credentialed, false);
    assert.equal(page.target.toString(), "http://127.0.0.1:8766/index.html");
  });

  it("forwards path-host requests and preserves the query", () => {
    const ctx = context();
    const serving = forward(
      decide(
        new URL(
          `http://127.0.0.1:3333/dbc-1a2b3c4d-5e6f.cloud.databricks.com/serving-endpoints/chat/completions`,
        ),
        ctx,
      ),
    );
    assert.equal(serving.target.toString(), `${AWS_WORKSPACE}/serving-endpoints/chat/completions`);
    assert.equal(serving.credentialed && serving.profile, "aws");
    const app = forward(
      decide(new URL(`http://127.0.0.1:3333/${new URL(AITR_APP).host}/api/whoami?x=1`), ctx),
    );
    assert.equal(app.target.toString(), `${AITR_APP}/api/whoami?x=1`);
    assert.equal(app.credentialed && app.profile, "FEVM-AI-TRANSFORMATION");
  });

  it("rejects path-host segments that are not Databricks hosts", () => {
    const ctx = context();
    for (const path of ["/example.com/anything", "/static/app.js"]) {
      const decision = decide(new URL(`http://127.0.0.1:3333${path}`), ctx);
      assert.equal(decision.action, "reject", path);
      assert.equal(decision.action === "reject" && decision.status, 404);
    }
  });

  it("routes subdomain requests only to Databricks hosts", () => {
    const ctx = context({ subdomain: true, pathHost: false });
    const app = forward(
      decide(new URL(`http://${new URL(AITR_APP).host}.localhost:8787/api/whoami`), ctx),
    );
    assert.equal(app.target.toString(), `${AITR_APP}/api/whoami`);
    const attacker = decide(new URL("http://attacker.example.com.localhost:8787/"), ctx);
    assert.equal(attacker.action, "reject");
  });

  it("reports profile match failures as 502", () => {
    const decision = decide(
      new URL("http://127.0.0.1:3333/other-1111111111111111.aws.databricksapps.com/"),
      context(),
    );
    assert.equal(decision.action === "reject" && decision.status, 502);
  });
});

describe("credential pool", () => {
  it("creates one client per profile under concurrency", async () => {
    let created = 0;
    const pool = createCredentialPool({
      create: async () => {
        created += 1;
        await new Promise((resolve) => setTimeout(resolve, 5));
        return {} as never;
      },
    });
    await Promise.all(Array.from({ length: 50 }, () => pool.client("p")));
    assert.equal(created, 1);
  });
});
