import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  databricksServiceAuthCommand as serviceCommand,
  runDatabricksServiceAuth as runServiceAuth,
} from "@dbx-tools/cli-service/databricks";
import { databricksServiceAuthCommand, runDatabricksServiceAuth } from "../src/service-auth.ts";

describe("Databricks service authentication compatibility", () => {
  it("re-exports the cli-service implementation", () => {
    assert.equal(databricksServiceAuthCommand, serviceCommand);
    assert.equal(runDatabricksServiceAuth, runServiceAuth);
  });
});
