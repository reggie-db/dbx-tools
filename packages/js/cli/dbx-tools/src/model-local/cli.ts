/**
 * Lazy `dbx model-local` command.
 *
 * @module
 */

import { addArgs, parseArgs } from "@dbx-tools/cli-args";
import { exec } from "@dbx-tools/core";
import {
  checks,
  createLocalModels,
  localModelConfigOptions,
  LocalModelEnsureOptionsSchema,
  LocalModelOptionsSchema,
  type EnsureLocalModelResult,
  type LocalModelProgress,
  type LocalModels,
} from "@dbx-tools/model-local";
import { Command } from "commander";

/** Replaceable command boundaries used by tests and embedders. */
export interface ModelLocalCliDependencies {
  readonly createLocalModels?: typeof createLocalModels;
  readonly waitForSignal?: () => Promise<unknown>;
  readonly writeProgress?: (value: string) => void;
  readonly writeResult?: (value: unknown) => void;
}

/** One line per change of step or whole percent, so a download does not flood the terminal. */
function progressWriter(write: (value: string) => void) {
  let last = "";
  return (progress: LocalModelProgress) => {
    const label = progress.step === "runtime" ? "Ollama" : `${progress.model}: ${progress.status}`;
    const line = progress.total
      ? `${label} ${Math.floor(((progress.completed ?? 0) / progress.total) * 100)}%`
      : label;
    if (line !== last) write((last = line));
  };
}

/** Build the lazily loaded `dbx model-local` command. */
export function buildProgram(
  name = "dbx model-local",
  dependencies: ModelLocalCliDependencies = {},
): Command {
  const create = dependencies.createLocalModels ?? createLocalModels;
  const waitForSignal = dependencies.waitForSignal ?? exec.waitForParentTerminationSignal;
  const writeProgress =
    dependencies.writeProgress ?? ((value: string) => process.stderr.write(`${value}\n`));
  const writeResult =
    dependencies.writeResult ??
    ((value: unknown) => process.stdout.write(`${JSON.stringify(value, null, 2)}\n`));
  const program = addArgs(
    new Command()
      .name(name)
      .description("Install and serve local Ollama models")
      .showHelpAfterError(),
    LocalModelOptionsSchema,
    localModelConfigOptions,
  );
  const connect = () => {
    // Stdout is left to the JSON result.
    process.env.LOG_LEVEL ??= "warn";
    return create(parseArgs(program, LocalModelOptionsSchema));
  };

  /** Run `action`, then stop any server it started. */
  const using = async (action: (models: LocalModels) => Promise<unknown>) => {
    const models = connect();
    try {
      const result = await action(models);
      if (result !== undefined) writeResult(result);
    } finally {
      await models.close();
    }
  };

  const ensureCommand = (command: Command) =>
    addArgs(
      command.argument("<model...>", "Ollama model names"),
      LocalModelEnsureOptionsSchema,
      localModelConfigOptions,
    );

  /** Make each model ready. A model that cannot be made ready sets a failing exit code. */
  const ensureEach = async (command: Command, models: LocalModels, names: readonly string[]) => {
    const flags = parseArgs(command, LocalModelEnsureOptionsSchema);
    const results: (EnsureLocalModelResult & { readonly requested: string })[] = [];
    for (const requested of names) {
      const result = await models.ensure({
        model: requested,
        onProgress: progressWriter(writeProgress),
        ...(flags.install ? {} : { install: false }),
        ...(flags.force ? { defaultChecks: [checks.notDatabricksApp, checks.enoughDisk()] } : {}),
      });
      if (result.status === "unavailable") process.exitCode = 1;
      results.push({ requested, ...result });
    }
    return results;
  };

  program
    .command("status")
    .description("Show the server, hardware, disk and downloaded models")
    .action(() => using((models) => models.status()));

  program
    .command("check")
    .description("Report whether a model is downloaded and fits, without downloading it")
    .argument("<model>", "Ollama model name")
    .action((model: string) => using((models) => models.inspect(model)));

  const ensure = ensureCommand(
    program.command("ensure").description("Download Ollama and models that are missing, then exit"),
  );
  ensure.action((names: string[]) => using((models) => ensureEach(ensure, models, names)));

  const serve = ensureCommand(
    program.command("serve").description("Make models ready and keep the server until interrupted"),
  );
  serve.action((names: string[]) =>
    using(async (models) => {
      const results = await ensureEach(serve, models, names);
      if (results.some((result) => result.status !== "ready")) return results;
      writeResult(results);
      writeProgress("serving; press Ctrl+C to stop");
      await waitForSignal();
      return undefined;
    }),
  );

  program
    .command("unload")
    .description("Unload one model, or every loaded model, from memory")
    .argument("[model]", "Ollama model name")
    .action((model?: string) => using((models) => models.unload(model)));

  return program;
}
