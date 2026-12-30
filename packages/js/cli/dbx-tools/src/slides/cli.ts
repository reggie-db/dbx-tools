/**
 * Lazy `dbx slides` command.
 *
 * @module
 */

import { buildDeck, DeckBuildOptionsSchema } from "@dbx-tools/appkit-slides/deck-build";
import { addArgs, parseArgs } from "@dbx-tools/cli-args";
import { Command } from "commander";

/** Replaceable command boundaries used by tests and embedders. */
export interface SlidesCliDependencies {
  readonly buildDeck?: typeof buildDeck;
  readonly writeProgress?: (value: string) => void;
  readonly writeResult?: (value: unknown) => void;
}

/** Build the lazily loaded `dbx slides` command. */
export function buildProgram(
  name = "dbx slides",
  dependencies: SlidesCliDependencies = {},
): Command {
  const run = dependencies.buildDeck ?? buildDeck;
  const writeProgress =
    dependencies.writeProgress ?? ((value: string) => process.stderr.write(`${value}\n`));
  const writeResult =
    dependencies.writeResult ??
    ((value: unknown) => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`));
  const program = addArgs(
    new Command().name(name).description("Build a branded slide deck from a request"),
    DeckBuildOptionsSchema,
  );
  program
    .argument("<request>", "what the deck should say, for whom, and how long it should be")
    .action(async (request: string) => {
      const options = parseArgs(program, DeckBuildOptionsSchema);
      // Progress is reported line by line, and stdout is left to the JSON result.
      process.env.LOG_LEVEL ??= "warn";
      writeResult(await run(request, options, { onProgress: writeProgress }));
    });
  return program;
}
