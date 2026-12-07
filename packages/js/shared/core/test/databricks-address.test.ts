import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DatabricksAddressSchema,
  WorkspaceObjectKindSchema,
  databricksDomain,
  isDatabricksAppAddress,
  parseDatabricksAddress,
  workspaceObjectUrl,
  type WorkspaceObjectKind,
} from "../src/databricks-address.ts";
import { CloudProvider } from "../src/options.ts";

describe("parseDatabricksAddress", () => {
  const cases: Array<[string, Record<string, unknown> | undefined]> = [
    [
      "https://dbc-1a2b3c4d-5e6f.cloud.databricks.com/api/2.0/clusters/list",
      { kind: "workspace", cloud: "aws", origin: "https://dbc-1a2b3c4d-5e6f.cloud.databricks.com" },
    ],
    [
      "adb-1234567890123456.7.azuredatabricks.net",
      { kind: "workspace", cloud: "azure", workspaceId: "1234567890123456", shard: "7" },
    ],
    [
      "https://8259550397534943.3.gcp.databricks.com",
      { kind: "workspace", cloud: "gcp", workspaceId: "8259550397534943", shard: "3" },
    ],
    ["https://accounts.cloud.databricks.com", { kind: "account", cloud: "aws" }],
    ["https://accounts.azuredatabricks.net", { kind: "account", cloud: "azure" }],
    ["https://accounts.gcp.databricks.com", { kind: "account", cloud: "gcp" }],
    [
      "https://ai-transformation-queue-7474644928866155.aws.databricksapps.com/",
      {
        kind: "app",
        appName: "ai-transformation-queue",
        workspaceId: "7474644928866155",
        cloud: "aws",
        tier: "prod",
      },
    ],
    [
      "https://gtm-analytics-2548836972759138.18.azure.databricksapps.com/x",
      {
        kind: "app",
        appName: "gtm-analytics",
        workspaceId: "2548836972759138",
        cloud: "azure",
        shard: "18",
      },
    ],
    [
      "https://app-audience-builder-8259558401793270.gcp.databricksapps.com",
      {
        kind: "app",
        appName: "app-audience-builder",
        workspaceId: "8259558401793270",
        cloud: "gcp",
      },
    ],
    [
      "https://lw-oncall-factory-app-2548836972759138.18.azure.databricksapps.com",
      { kind: "app", appName: "lw-oncall-factory-app", workspaceId: "2548836972759138" },
    ],
    [
      "https://murmur-6051921418418893.staging.aws.databricksapps.com",
      { kind: "app", tier: "staging", cloud: "aws", workspaceId: "6051921418418893" },
    ],
    [
      "https://dev-app-8259551752363285.dev.gcp.databricksapps.com",
      { kind: "app", tier: "dev", cloud: "gcp", appName: "dev-app" },
    ],
    ["https://custom.databricksapps.com", { kind: "app", tier: "prod" }],
    ["https://example.com", undefined],
    ["http://dbc-1a2b3c4d-5e6f.cloud.databricks.com", undefined],
    ["https://evil-databricksapps.com", undefined],
    ["https://databricksapps.com.example.org", undefined],
    ["https://gw-1.service-direct.cloud.databricks.com", undefined],
  ];

  for (const [input, expected] of cases) {
    it(`classifies ${input}`, () => {
      const address = parseDatabricksAddress(input);
      if (!expected) {
        assert.equal(address, undefined);
        return;
      }
      assert.ok(address);
      assert.deepEqual(DatabricksAddressSchema.parse(address), address);
      for (const [key, value] of Object.entries(expected)) {
        assert.equal((address as Record<string, unknown>)[key], value, key);
      }
    });
  }

  it("leaves unrecognized app shapes without a name or id", () => {
    const address = parseDatabricksAddress("https://custom.databricksapps.com");
    assert.equal(address?.kind, "app");
    assert.ok(address && !("appName" in address));
    assert.ok(address && !("workspaceId" in address));
  });

  it("does not derive a workspace id from an AWS host or a digit run", () => {
    assert.equal(
      (
        parseDatabricksAddress("https://dbc-1a2b3c4d-5e6f.cloud.databricks.com") as {
          workspaceId?: string;
        }
      ).workspaceId,
      undefined,
    );
    assert.equal(
      parseDatabricksAddress("https://pl-12345678901234.internal.example.com"),
      undefined,
    );
  });

  it("reads the console workspace id and object from the URL", () => {
    const address = parseDatabricksAddress(
      "https://dbc-1a2b3c4d-5e6f.cloud.databricks.com/jobs/123?o=1234567890123456",
    );
    assert.equal(address?.kind, "workspace");
    assert.ok(address?.kind === "workspace");
    assert.equal(address.workspaceId, "1234567890123456");
    assert.deepEqual(address.object, { kind: "job", id: "123" });
  });

  it("reads a console app reference", () => {
    const address = parseDatabricksAddress(
      "https://8259550397534943.3.gcp.databricks.com/apps/central-acc-rev-elastic-report?isDbOne=true",
    );
    assert.ok(address?.kind === "workspace");
    assert.deepEqual(address.object, { kind: "app", id: "central-acc-rev-elastic-report" });
  });
});

describe("workspaceObjectUrl", () => {
  const azure = "adb-2548836972759138.18.azuredatabricks.net";

  it("builds a job link", () => {
    assert.equal(
      workspaceObjectUrl(azure, { kind: "job", id: "123" }),
      "https://adb-2548836972759138.18.azuredatabricks.net/jobs/123",
    );
  });

  it("builds catalog, app, and notebook links", () => {
    assert.equal(
      workspaceObjectUrl(azure, { kind: "catalog_object", id: "main.sales.orders" }),
      `https://${azure}/explore/data/main/sales/orders`,
    );
    assert.equal(
      workspaceObjectUrl(azure, { kind: "app", id: "lens-iq" }),
      `https://${azure}/apps-v2/app/lens-iq/overview`,
    );
    assert.equal(
      workspaceObjectUrl(azure, { kind: "notebook", id: "42" }),
      `https://${azure}/#notebook/42`,
    );
  });

  it("encodes identifiers", () => {
    assert.equal(
      workspaceObjectUrl(azure, { kind: "query", id: "a b/c" }),
      `https://${azure}/sql/editor/a%20b%2Fc`,
    );
  });

  it("round-trips normalized Genie conversation links and encoded identifiers", () => {
    for (const host of [azure, `https://${azure}/`, `https://${azure.toUpperCase()}/?o=42`]) {
      const object = {
        kind: "genie_space",
        id: "space with/slash",
        conversationId: "chat?#/two",
      } as const;
      const url = workspaceObjectUrl(host, object);
      assert.equal(url, `https://${azure}/genie/rooms/space%20with%2Fslash/chats/chat%3F%23%2Ftwo`);
      const address = parseDatabricksAddress(url!);
      assert.ok(address?.kind === "workspace");
      assert.deepEqual(address.object, object);
    }
    assert.equal(
      workspaceObjectUrl(azure, { kind: "job", id: "1", conversationId: "chat" }),
      undefined,
    );
    assert.equal(
      workspaceObjectUrl(azure, { kind: "genie_space", id: "1", conversationId: " " }),
      undefined,
    );
  });

  it("adds the workspace id only on request", () => {
    assert.equal(
      workspaceObjectUrl(azure, { kind: "job", id: "1" }, { includeWorkspaceId: true }),
      `https://${azure}/jobs/1?o=2548836972759138`,
    );
    assert.equal(
      workspaceObjectUrl(
        "https://dbc-1a2b3c4d-5e6f.cloud.databricks.com",
        { kind: "job", id: "1" },
        { includeWorkspaceId: true },
      ),
      "https://dbc-1a2b3c4d-5e6f.cloud.databricks.com/jobs/1",
    );
  });

  it("uses unrecognized hosts as given and refuses non-workspace targets", () => {
    assert.equal(
      workspaceObjectUrl("https://dbx.internal.example.com/", { kind: "experiment", id: "42" }),
      "https://dbx.internal.example.com/ml/experiments/42",
    );
    assert.equal(
      workspaceObjectUrl("https://accounts.cloud.databricks.com", { kind: "job", id: "1" }),
      undefined,
    );
    assert.equal(
      workspaceObjectUrl("https://lens-iq-7474652124440999.aws.databricksapps.com", {
        kind: "job",
        id: "1",
      }),
      undefined,
    );
  });

  it("returns undefined for an unknown kind or empty id", () => {
    assert.equal(
      workspaceObjectUrl(azure, { kind: "unknown" as WorkspaceObjectKind, id: "1" }),
      undefined,
    );
    assert.equal(workspaceObjectUrl(azure, { kind: "job", id: " " }), undefined);
  });

  it("round-trips every identifier-specific kind", () => {
    for (const kind of WorkspaceObjectKindSchema.options) {
      const id = kind === "catalog_object" ? "main.sales.orders" : "obj-1";
      const url = workspaceObjectUrl(azure, { kind, id });
      assert.ok(url, kind);
      const address = parseDatabricksAddress(url);
      assert.ok(address?.kind === "workspace", kind);
      assert.deepEqual(address.object, { kind, id }, kind);
    }
  });
});

describe("helpers", () => {
  it("recognizes app addresses only", () => {
    assert.equal(
      isDatabricksAppAddress("https://cod-coach-8259564384396493.gcp.databricksapps.com"),
      true,
    );
    assert.equal(
      isDatabricksAppAddress("http://cod-coach-8259564384396493.gcp.databricksapps.com"),
      false,
    );
    assert.equal(isDatabricksAppAddress("https://accounts.cloud.databricks.com"), false);
  });

  it("maps clouds to workspace domains", () => {
    assert.equal(databricksDomain(CloudProvider.Aws), "cloud.databricks.com");
    assert.equal(databricksDomain(CloudProvider.Azure), "azuredatabricks.net");
    assert.equal(databricksDomain(CloudProvider.Gcp), "gcp.databricks.com");
  });
});
