import assert from "node:assert/strict";
import { describe, it } from "node:test";
import pg from "pg";
import { connectionUri } from "../src/connection.ts";

describe("PostgreSQL connection URI", () => {
  it("encodes special characters and round-trips through the PostgreSQL parser", () => {
    const uri = connectionUri({
      host: "ep.example.com",
      port: 5432,
      database: "data with space",
      user: "service@workspace",
      password: "p@ss:%/?#word",
      ssl: { rejectUnauthorized: true },
    });
    const parsed = new pg.Client({ connectionString: uri });
    assert.equal(parsed.host, "ep.example.com");
    assert.equal(parsed.port, 5432);
    assert.equal(parsed.database, "data with space");
    assert.equal(parsed.user, "service@workspace");
    assert.equal(parsed.password, "p@ss:%/?#word");
    assert.equal(new URL(uri).searchParams.get("sslmode"), "verify-full");
  });

  it("supports IPv6 and explicit disabled TLS", () => {
    const uri = connectionUri({
      host: "::1",
      port: 5433,
      database: "app",
      user: "app",
      password: "password",
      ssl: false,
    });
    assert.match(uri, /^postgresql:\/\/app:password@\[::1\]:5433\/app\?sslmode=disable$/);
  });

  it("refuses incomplete or non-portable configurations", () => {
    const config = {
      host: "ep.example.com",
      port: 5432,
      database: "app",
      user: "app",
      password: "password",
      ssl: { rejectUnauthorized: true },
    } as const;
    for (const override of [
      { host: "/tmp/socket" },
      { host: "other:5432" },
      { host: "" },
      { port: undefined },
      { port: 0 },
      { database: "" },
      { database: "other/name" },
      { user: "" },
      { password: " " },
      { ssl: undefined },
      { ssl: { rejectUnauthorized: false } },
      { ssl: { ca: "custom-ca", rejectUnauthorized: true } },
    ]) {
      assert.throws(
        () => connectionUri({ ...config, ...override }),
        /connection URI|TLS configuration/,
      );
    }
  });
});
