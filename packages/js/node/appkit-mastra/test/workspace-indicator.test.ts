import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it, mock } from "node:test";
import { ServiceContext } from "@databricks/appkit";

import { workspaceIndicatorLabel } from "../src/_workspace-indicator.ts";

const KEYS = ["DATABRICKS_CONFIG_FILE", "DATABRICKS_CONFIG_PROFILE"] as const;
let saved: Partial<Record<(typeof KEYS)[number], string>>;
let directory: string;

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
  directory = mkdtempSync(join(tmpdir(), "workspace-indicator-"));
  const file = join(directory, "databrickscfg");
  // Two profiles, no DEFAULT: nothing is selected without an explicit choice.
  writeFileSync(
    file,
    [
      "[CUSTOMER-DEV]",
      "host = https://dbc-11111111-1111.cloud.databricks.com",
      "token = test-placeholder",
      "[CUSTOMER-PROD]",
      "host = https://dbc-22222222-2222.cloud.databricks.com",
      "token = test-placeholder",
      "",
    ].join("\n"),
  );
  process.env.DATABRICKS_CONFIG_FILE = file;
  delete process.env.DATABRICKS_CONFIG_PROFILE;
});

afterEach(() => {
  mock.restoreAll();
  for (const key of KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  rmSync(directory, { recursive: true, force: true });
});

const DEV = "https://dbc-11111111-1111.cloud.databricks.com";
const PROD = "https://dbc-22222222-2222.cloud.databricks.com";
const OTHER = "https://dbc-33333333-3333.cloud.databricks.com";

const noLookup = async () => {
  throw new Error("Workspace name must not replace a configured profile label");
};

describe("workspace indicator label", () => {
  it("names the profile configured for the workspace actually serving chat", async () => {
    process.env.DATABRICKS_CONFIG_PROFILE = "CUSTOMER-PROD";
    assert.equal(
      await workspaceIndicatorLabel({ servingHost: async () => DEV, workspaceName: noLookup }),
      "CUSTOMER-DEV",
    );
  });

  it("uses the selected profile label, not the Accounts API name, before AppKit starts", async () => {
    mock.method(ServiceContext, "isInitialized", () => false);
    process.env.DATABRICKS_CONFIG_PROFILE = "CUSTOMER-PROD";
    assert.equal(await workspaceIndicatorLabel({ workspaceName: noLookup }), "CUSTOMER-PROD");
  });

  it("breaks same-workspace ties with the selected profile", async () => {
    writeFileSync(
      process.env.DATABRICKS_CONFIG_FILE!,
      [
        "[ALPHA]",
        `host = ${PROD}`,
        "token = test-placeholder",
        "[BETA]",
        `host = ${PROD}`,
        "token = test-placeholder",
        "",
      ].join("\n"),
    );
    process.env.DATABRICKS_CONFIG_PROFILE = "BETA";
    assert.equal(
      await workspaceIndicatorLabel({ servingHost: async () => PROD, workspaceName: noLookup }),
      "BETA",
    );
  });

  it("never labels another workspace's profile and falls back to the nonsecret name", async () => {
    process.env.DATABRICKS_CONFIG_PROFILE = "CUSTOMER-PROD";
    const serving = { servingHost: async () => OTHER };
    assert.equal(
      await workspaceIndicatorLabel({
        ...serving,
        workspaceName: async () => " Customer Workspace ",
      }),
      "Customer Workspace",
    );
    const hidden = await workspaceIndicatorLabel({
      ...serving,
      workspaceName: async () => undefined,
    });
    assert.equal(hidden, null);
    assert.doesNotMatch(String(hidden), /test-placeholder/);
  });

  it("uses the nonsecret workspace name when no profile label is configured", async () => {
    writeFileSync(process.env.DATABRICKS_CONFIG_FILE!, "");
    delete process.env.DATABRICKS_CONFIG_PROFILE;
    assert.equal(
      await workspaceIndicatorLabel({
        servingHost: async () => DEV,
        workspaceName: async () => " Serving Workspace ",
      }),
      "Serving Workspace",
    );
  });
});
