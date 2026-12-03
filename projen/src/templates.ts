/** Reusable helpers for readable embedded source templates. */

import { dedent } from "@dbx-tools/shared-core";

/** Dedent a template and apply a fixed number of leading spaces to non-empty lines. */
export function indentBlock(indentation: number, source: string): string {
  const padding = " ".repeat(indentation);
  return dedent(source)
    .split("\n")
    .map((line) => (line ? `${padding}${line}` : line))
    .join("\n");
}
