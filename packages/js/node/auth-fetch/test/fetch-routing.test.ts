import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AuthType } from "@dbx-tools/shared-auth";

import { AITR_APP, AWS_WORKSPACE, AZURE_WORKSPACE, PROFILES } from "./fetch-helpers.ts";
import { createCredentialPool } from "../src/credentials.ts";
import { decide, type Decision } from "../src/decide.ts";
import {
  DatabricksFetchOptionsSchema,
  IDENTITY_STRIP_HEADERS,
  resolveDatabricksFetchOptions,
  RouteSchema,
} from "../src/options.ts";
import { classifyUpstream, matchProfile, ProfileMatchError } from "../src/upstream.ts";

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
    assert.deepEqual(options.preferAuthType, [
      AuthType.DatabricksCli,
      AuthType.OAuthM2M,
      AuthType.PersonalAccessToken,
    ]);
    assert.deepEqual(
      resolveDatabricksFetchOptions({ preferAuthType: AuthType.PersonalAccessToken })
        .preferAuthType,
      [AuthType.PersonalAccessToken],
    );
    assert.equal(
      DatabricksFetchOptionsSchema.safeParse({ preferAuthType: ["unknown"] }).success,
      false,
    );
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

  it("uses the auth owner's preference for multiple profiles on one host", () => {
    const upstream = classifyUpstream(AWS_WORKSPACE)!;
    const base = PROFILES[0]!;
    const profiles = [
      { ...base, name: "machine", authType: AuthType.OAuthM2M },
      { ...base, name: "DEFAULT", authType: AuthType.PersonalAccessToken },
      { ...base, name: "user" },
      { ...base, name: "gateway-pat", authType: AuthType.PersonalAccessToken },
    ];
    assert.equal(matchProfile(upstream, { profiles }), "user");
    assert.equal(
      matchProfile(upstream, { profiles, preferAuthType: AuthType.OAuthM2M }),
      "machine",
    );
    assert.equal(matchProfile(upstream, { profiles, staticProfile: "machine" }), "machine");
    assert.equal(matchProfile(upstream, { profiles, ruleProfile: "DEFAULT" }), "DEFAULT");
    assert.equal(
      matchProfile({ ...upstream, profile: "gateway-pat" }, { profiles }),
      "gateway-pat",
    );
    assert.equal(matchProfile(upstream, { profiles, fallbackProfile: "DEFAULT" }), "DEFAULT");
    assert.throws(
      () => matchProfile(upstream, { profiles, preferAuthType: [] }),
      ProfileMatchError,
    );
    assert.throws(
      () => matchProfile(upstream, { profiles, preferAuthType: AuthType.PersonalAccessToken }),
      ProfileMatchError,
    );
  });

  it("applies the same preference to workspace-id matches for app hosts", () => {
    const base = PROFILES[2]!;
    assert.equal(
      matchProfile(classifyUpstream(AITR_APP)!, {
        profiles: [{ ...base, name: "PAT", authType: AuthType.PersonalAccessToken }, base],
      }),
      base.name,
    );
  });

  it("does not use auth type to choose among conflicting account identities", () => {
    const host = "https://accounts.cloud.databricks.com";
    const base = PROFILES[0]!;
    assert.throws(
      () =>
        matchProfile(classifyUpstream(host)!, {
          profiles: [
            { ...base, host, name: "user", target: "account", accountId: "one" },
            {
              ...base,
              host,
              name: "PAT",
              target: "account",
              accountId: "two",
              authType: AuthType.PersonalAccessToken,
            },
          ],
        }),
      ProfileMatchError,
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
    const entered = Promise.withResolvers<void>();
    const release = Promise.withResolvers<void>();
    const pool = createCredentialPool({
      create: async () => {
        created += 1;
        entered.resolve();
        await release.promise;
        return {} as never;
      },
    });
    const requests = Array.from({ length: 50 }, () => pool.client("p"));
    await entered.promise;
    assert.equal(created, 1);
    release.resolve();
    await Promise.all(requests);
    assert.equal(created, 1);
  });
});
