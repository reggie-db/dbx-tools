/** Environment marker set after the workspace root compile has completed. */
export const WORKSPACE_PREPACK_COMPILED_ENV = "DBX_TOOLS_WORKSPACE_PREPACK_COMPILED";

/** Shell command used by generated package prepack tasks to avoid repeating a root compile. */
export function workspacePrepackCompileCommand(): string {
  return `[ "\${${WORKSPACE_PREPACK_COMPILED_ENV}:-0}" = "1" ] || bun run compile`;
}
