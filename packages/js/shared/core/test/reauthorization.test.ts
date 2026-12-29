import { describe, expect, test } from "bun:test";

import {
  ASSUMED_TOKEN_LIFETIME_MS,
  accessTokenExpiresAt,
  ReauthResumeDataSchema,
  ReauthSuspendPayloadSchema,
} from "../src/reauthorization.ts";

const NOW = 1_700_000_000_000;
const jwt = (claims: object) =>
  `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;

describe("accessTokenExpiresAt", () => {
  test("reads the exp claim from a bearer value", () => {
    expect(accessTokenExpiresAt(`Bearer ${jwt({ exp: NOW / 1_000 + 120 })}`, NOW)).toBe(
      NOW + 120_000,
    );
  });

  test("assumes a conservative lifetime without a readable claim", () => {
    for (const token of [undefined, "opaque-token", jwt({ scope: "all-apis" })]) {
      expect(accessTokenExpiresAt(token, NOW)).toBe(NOW + ASSUMED_TOKEN_LIFETIME_MS);
    }
  });
});

describe("reauthorization wire contract", () => {
  test("accepts only an explicit continuation", () => {
    expect(ReauthResumeDataSchema.safeParse({ reauthorized: true }).success).toBe(true);
    for (const value of [{ approved: true }, { reauthorized: false }, "yes", undefined]) {
      expect(ReauthResumeDataSchema.safeParse(value).success).toBe(false);
    }
  });

  test("carries no credential data", () => {
    expect(
      ReauthSuspendPayloadSchema.parse({
        reason: "reauth-required",
        trigger: "rejected",
        token: "secret",
      }),
    ).toEqual({ reason: "reauth-required", trigger: "rejected" });
  });
});
