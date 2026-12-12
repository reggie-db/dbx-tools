/** Thin CLI boundary for the owning OpenCode launcher package. */

import { runOpenCode, type RunOpenCodeOptions } from "@dbx-tools/opencode";

/** Preserve the command-facing name while delegating all runtime work. */
export function runCode(options: RunOpenCodeOptions): Promise<number> {
  return runOpenCode(options);
}
