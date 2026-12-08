import { afterEach, describe, expect, it } from "bun:test";
import { resolve } from "node:path";
import { createPresentationDemoComposition } from "../presentation-demo.ts";
import { DBX_TOOLS_PRESENTATION_ID } from "../../shared/presentation-demo.ts";

const ENVIRONMENT_KEYS = ["TURBOSLIDE_PROJECT_DIR", "TURBOSLIDE_DECK_DIR", "TURBOSLIDE_EXECUTABLE"];
const originalEnvironment = Object.fromEntries(
  ENVIRONMENT_KEYS.map((key) => [key, process.env[key]]),
);

afterEach(() => {
  for (const key of ENVIRONMENT_KEYS) {
    const value = originalEnvironment[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("presentation demo configuration", () => {
  it("uses the project collection without implicitly selecting its scratch CLI", () => {
    const projectDirectory = resolve(".tmp/presentation-demo-project");
    process.env.TURBOSLIDE_PROJECT_DIR = projectDirectory;
    delete process.env.TURBOSLIDE_DECK_DIR;
    delete process.env.TURBOSLIDE_EXECUTABLE;

    expect(createPresentationDemoComposition().config).toMatchObject({
      source: {
        cwd: projectDirectory,
        deckDirectory: resolve(projectDirectory, "decks", DBX_TOOLS_PRESENTATION_ID),
      },
    });
    expect(createPresentationDemoComposition().config.source).not.toHaveProperty("executable");
  });

  it("retains an explicit native CLI executable override", () => {
    const executable = resolve(".tmp/dbx-slides/bin/dbx-slides");
    process.env.TURBOSLIDE_EXECUTABLE = executable;

    expect(createPresentationDemoComposition().config.source).toMatchObject({ executable });
  });
});
