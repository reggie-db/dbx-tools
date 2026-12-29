/** Shared subprocess policy for Projen source and task entrypoints. */

import { bunExecutable, spawnSync, type ChildProcessResult, spawn } from "@dbx-tools/core";

export interface TaskCommandOptions {
  readonly env?: NodeJS.ProcessEnv;
  readonly stderr?: "ignore" | "inherit";
}

export interface CaptureTaskCommandOptions extends TaskCommandOptions {
  /** Throw on a nonzero exit instead of returning an empty string. */
  readonly check?: boolean;
}

interface TaskSubprocessOptions extends TaskCommandOptions {
  readonly check: boolean;
  readonly signal?: AbortSignal;
  readonly stdout: "capture" | "ignore" | "inherit";
}

function taskSubprocess(
  cwd: string,
  command: string,
  args: readonly string[],
  options: TaskSubprocessOptions,
) {
  return {
    command: command === "bun" ? bunExecutable() : command,
    args: [...args],
    options: {
      cwd,
      env: options.env,
      stdout: options.stdout,
      stderr: options.stderr ?? (options.stdout === "capture" ? "ignore" : options.stdout),
      stdin: "ignore" as const,
      signal: options.signal,
      check: options.check,
    },
  };
}

/** Run a non-interactive command with inherited output and checked exit status. */
export function runTaskCommand(
  cwd: string,
  command: string,
  args: readonly string[],
  options: TaskCommandOptions = {},
): void {
  const subprocess = taskSubprocess(cwd, command, args, {
    ...options,
    stdout: "inherit",
    check: true,
  });
  spawnSync(subprocess.command, subprocess.args, subprocess.options);
}

/** Start one supervised task command and return its live process handle. */
export function spawnTaskCommand(
  cwd: string,
  command: string,
  args: readonly string[],
  options: TaskCommandOptions & { readonly signal?: AbortSignal } = {},
): ChildProcessResult {
  const subprocess = taskSubprocess(cwd, command, args, {
    ...options,
    stdout: "inherit",
    check: true,
  });
  return spawn(subprocess.command, subprocess.args, subprocess.options);
}

/** Start a group together and stop all live siblings on launch or execution failure. */
export async function runTaskGroup(
  commands: readonly (() => ChildProcessResult)[],
  onSuccess?: (index: number) => void,
): Promise<void> {
  const children: ChildProcessResult[] = [];
  try {
    for (const start of commands) children.push(start());
    await Promise.all(children.map((child, index) => child.then(() => onSuccess?.(index))));
  } catch (error) {
    // Attach rejection handlers even if a later spawn threw synchronously.
    const settled = Promise.allSettled(children);
    const stopped = await Promise.allSettled(
      children.map(async (child) => {
        if (child.exitCode === null && child.signalCode === null) await child.shutdown();
      }),
    );
    const failures = stopped.flatMap((result) =>
      result.status === "rejected" ? [result.reason] : [],
    );
    if (failures.length) {
      throw new AggregateError([error, ...failures], "Failed to stop task siblings");
    }
    await settled;
    throw error;
  }
}

/** Capture trimmed stdout, optionally throwing when the command fails. */
export function captureTaskCommand(
  cwd: string,
  command: string,
  args: readonly string[],
  options: CaptureTaskCommandOptions = {},
): string {
  const subprocess = taskSubprocess(cwd, command, args, {
    ...options,
    stdout: "capture",
    check: options.check ?? false,
  });
  const result = spawnSync(subprocess.command, subprocess.args, subprocess.options);
  return result.exitCode === 0 ? (result.stdout?.trim() ?? "") : "";
}

/** Run a command with inherited output and return whether it exited successfully. */
export function tryTaskCommand(
  cwd: string,
  command: string,
  args: readonly string[],
  options: TaskCommandOptions = {},
): boolean {
  const subprocess = taskSubprocess(cwd, command, args, {
    ...options,
    stdout: "inherit",
    check: false,
  });
  return spawnSync(subprocess.command, subprocess.args, subprocess.options).exitCode === 0;
}

/** Whether a quiet, non-interactive command exits successfully. */
export function taskCommandSucceeds(
  cwd: string,
  command: string,
  args: readonly string[],
  options: Pick<TaskCommandOptions, "env"> = {},
): boolean {
  const subprocess = taskSubprocess(cwd, command, args, {
    ...options,
    stdout: "ignore",
    check: false,
  });
  return spawnSync(subprocess.command, subprocess.args, subprocess.options).exitCode === 0;
}
