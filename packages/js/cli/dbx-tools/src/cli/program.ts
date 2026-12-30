/**
 * Commander entry for `dbx` and its `dbx-tools` alias.
 *
 * `projen` bootstraps or repairs a workspace and forwards to projen.
 * `dev` discovers, links, and supervises local development packages.
 * `appkit` provides AppKit environment helpers.
 * `auth` manages Databricks OAuth and access tokens.
 * `brand` researches and exports portable brand packages.
 * `slides` builds a branded slide deck from a request.
 * `opencode` runs pinned native OpenCode through Bun with Databricks routing.
 * `update` upgrades the globally installed CLI.
 * `tunnel` runs a public portr tunnel with passwordless access gating.
 *
 * Feature commands install their packages on first use, load their modules only
 * when selected, and forward their complete argument list, including `--help`.
 *
 * @module
 */
import { basename } from "node:path";
import { Command } from "commander";
import { runCliMain as runCliMainImplementation } from "../_cli-main.ts";
import { prepareFeature } from "../_install.ts";
import { ensureWorkspaceReady, runBun, runProjen } from "../bun.ts";
import type { FeatureName } from "../features/features.ts";
import { findWorkspaceRoot, needsBootstrap, needsToolchain } from "../root.ts";

/** Commands the bin exposes, and the names help is rendered under. */
const PROGRAM_NAMES = ["dbx", "dbx-tools"] as const;

type ProgramBuilder = (name: string) => Command;

interface ForwardedCommand {
  readonly description: string;
  readonly load: () => Promise<ProgramBuilder>;
}

/** Forwarded commands in help order. Each loads its modules only after its packages are installed. */
const FORWARDED_COMMANDS = {
  opencode: {
    description: "Run native OpenCode with Databricks models and AI Decide routing",
    load: async () => (await import("../opencode/cli.ts")).buildProgram,
  },
  update: {
    description: "Upgrade the globally installed dbx CLI",
    load: async () => (await import("../update/cli.ts")).buildProgram,
  },
  dev: {
    description: "Discover, link, and supervise local development packages",
    load: async () => (await import("../dev/cli.ts")).buildProgram,
  },
  appkit: {
    description: "AppKit helpers (env: print the environment an AppKit app resolves)",
    load: async () => (await import("../appkit/cli.ts")).buildProgram,
  },
  auth: {
    description: "Authenticate to Databricks and manage OAuth tokens",
    load: async () => (await import("../auth/cli.ts")).buildProgram,
  },
  brand: {
    description: "Research and export a portable brand package",
    load: async () => (await import("../brand/cli.ts")).buildProgram,
  },
  slides: {
    description: "Build a branded slide deck from a request",
    load: async () => (await import("../slides/cli.ts")).buildProgram,
  },
  tunnel: {
    description: "Run a public portr tunnel with an email-OTP gate",
    load: async () => (await import("../tunnel/cli.ts")).buildProgram,
  },
  "lakebase-proxy": {
    description: "Run the Node Databricks Lakebase PostgreSQL proxy",
    load: async () => (await import("../lakebase-proxy/cli.ts")).buildProgram,
  },
  "auth-proxy": {
    description: "Run a local proxy that adds Databricks credentials to upstream requests",
    load: async () => (await import("../auth-proxy/cli.ts")).buildProgram,
  },
  "model-gateway": {
    description: "Run the foreground AppKit Databricks model gateway",
    load: async () => (await import("../model-gateway/cli.ts")).buildProgram,
  },
  genie: {
    description: "Run managed Genie Code through a local Databricks model gateway",
    load: async () => (await import("../genie-code/cli.ts")).buildProgram,
  },
  graphiti: {
    description: "Run Graphiti or manage its current-user desktop service",
    load: async () => (await import("../graphiti/cli.ts")).buildProgram,
  },
} as const satisfies Partial<Record<FeatureName, ForwardedCommand>>;

type ForwardedCommandName = keyof typeof FORWARDED_COMMANDS;

/**
 * Install the packages `name` needs, then load its Commander program under
 * `programName`. Failures while importing the installed modules keep their
 * original diagnostics.
 */
export async function loadCommandProgram(
  name: ForwardedCommandName,
  programName: string,
): Promise<Command> {
  await prepareFeature(name);
  return (await FORWARDED_COMMANDS[name].load())(programName);
}

/**
 * Prepare the workspace at `root`, then run projen (via bun) with `projenArgs`.
 *
 * Three cases, in order:
 *   - no `.projenrc.ts` at all -> full bootstrap (scaffold + install + synth),
 *     which already runs the initial synth; nothing more to forward.
 *   - a `.projenrc.ts` but the engine/toolchain isn't installed (e.g. a freshly
 *     copied project whose generated files + manifests are gitignored) -> seed
 *     the toolchain, then run the INITIAL synth directly (the projen tasks the
 *     args would name, like `sync`, don't exist until `.projenrc.ts` has run
 *     once), and install. Don't forward `projenArgs` - the synth is the work.
 *   - otherwise (established workspace) -> ensure deps, bring the engine up to
 *     this CLI's version, then forward to projen.
 */
export async function prepareAndRunProjen(projenArgs: string[], startDir?: string): Promise<void> {
  const root = await findWorkspaceRoot(startDir);
  const { bootstrapWorkspace, ensureEngineCurrent, runInitialSynth, seedToolchain } =
    await import("../_bootstrap.ts");
  if (needsBootstrap(root)) {
    bootstrapWorkspace(root);
    return;
  }
  if (needsToolchain(root)) {
    seedToolchain(root);
    runInitialSynth(root);
    runBun(["install"], root);
    return;
  }
  ensureWorkspaceReady(root);
  ensureEngineCurrent(root);
  runProjen(projenArgs, root);
}

/**
 * Mount `name` as a command that captures every following token verbatim and
 * hands it to the program `loadCommandProgram` resolves. `helpOption(false)` is
 * what lets `--help` through to the child instead of being answered here, and
 * `passThroughOptions()` keeps unknown flags in that token list so the child
 * program owns them.
 */
function addForwardedCommand(program: Command, name: ForwardedCommandName): void {
  program
    .command(name)
    .description(FORWARDED_COMMANDS[name].description)
    .argument("[args...]", `arguments forwarded to ${name}`)
    .enablePositionalOptions()
    .allowUnknownOption()
    .passThroughOptions()
    .allowExcessArguments()
    .helpOption(false)
    .action(async (args: string[]) => {
      await (
        await loadCommandProgram(name, `${program.name()} ${name}`)
      ).parseAsync(args, {
        from: "user",
      });
    });
}

/** Build the `dbx` commander program (no side effects until parsed). */
export function buildProgram(name: string = PROGRAM_NAMES[0]): Command {
  const program = new Command()
    .name(name)
    .description(
      "Databricks developer tools: workspace lifecycle, AppKit env, auth, brand generation, tunnels, and local proxies",
    )
    .enablePositionalOptions()
    .showHelpAfterError()
    .helpOption("-h, --help", `Show ${name} help`);

  program
    .command("projen")
    .description("Bootstrap or repair a dbx-tools workspace, then forward to projen")
    .argument("[projenArgs...]", "Projen task and arguments, for example sync")
    .allowUnknownOption()
    .allowExcessArguments()
    .helpOption(false)
    .action(async (projenArgs: string[]) => {
      await prepareFeature("projen");
      await prepareAndRunProjen(projenArgs);
    });

  for (const command of Object.keys(FORWARDED_COMMANDS) as ForwardedCommandName[]) {
    addForwardedCommand(program, command);
  }

  return program;
}

/** Build the complete command tree used for generated documentation. */
export async function buildDocumentationProgram(name: string = PROGRAM_NAMES[0]): Promise<Command> {
  const program = buildProgram(name);
  const children = await Promise.all(
    (Object.keys(FORWARDED_COMMANDS) as ForwardedCommandName[]).map(async (command) =>
      (await FORWARDED_COMMANDS[command].load())(command),
    ),
  );
  (program.commands as Command[]).splice(1, program.commands.length - 1);
  for (const child of children) program.addCommand(child);
  return program;
}

/**
 * Program name for help output: whichever bin the user actually typed, so
 * `dbx-tools --help` doesn't document itself as `dbx`. Falls back to `dbx`.
 */
function programName(argv: string[]): string {
  const invoked = argv[1] ? basename(argv[1]).replace(/\.(?:[cm]?[jt]s)$/, "") : undefined;
  return PROGRAM_NAMES.find((candidate) => candidate === invoked) ?? PROGRAM_NAMES[0];
}

/** Parse `argv` (a `process.argv`) and run the matching command. */
export async function runCli(argv: string[]): Promise<void> {
  await buildProgram(programName(argv)).parseAsync(argv);
}

/** Run a CLI task with the shared public process boundary. */
export const runCliMain = runCliMainImplementation;
