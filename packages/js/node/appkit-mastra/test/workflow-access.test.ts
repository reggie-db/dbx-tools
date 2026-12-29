import assert from "node:assert/strict";
import { it } from "node:test";
import { Mastra } from "@mastra/core/mastra";
import { InMemoryStore } from "@mastra/core/storage";
import { createStep, createWorkflow } from "@mastra/core/workflows";
import { z } from "zod";

import { WORKFLOW_STREAM } from "../src/_server-routes.ts";
import { workflowRunAccess } from "../src/chat.ts";

it("opens a stored workflow run only for the user who started it", async () => {
  const pause = createStep({
    id: "pause",
    inputSchema: z.object({}),
    outputSchema: z.object({}),
    execute: async ({ suspend }) => suspend({}),
  });
  const workflow = createWorkflow({
    id: "paused",
    inputSchema: z.object({}),
    outputSchema: z.object({}),
  })
    .then(pause)
    .commit();
  const mastra = new Mastra({
    workflows: { paused: workflow },
    storage: new InMemoryStore(),
    logger: false,
  });
  const run = await mastra.getWorkflow("paused").createRun({ resourceId: "alice" });
  assert.equal((await run.start({ inputData: {} })).status, "suspended");

  assert.equal(await workflowRunAccess(mastra, "paused", run.runId, "alice"), true);
  assert.equal(await workflowRunAccess(mastra, "paused", run.runId, "bob"), false);
  assert.equal(await workflowRunAccess(mastra, "paused", run.runId, undefined), false);
  assert.equal(await workflowRunAccess(mastra, "paused", "new-run", "bob"), true);
});

it("matches only the workflow stream route", () => {
  assert.equal(WORKFLOW_STREAM.exec("/route/workflows/paused/stream")?.[1], "paused");
  assert.equal(WORKFLOW_STREAM.exec("/route/workflows/paused"), null);
});
