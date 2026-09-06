/**
 * Exercises the generated JSON binding from the command line.
 */

import { parseJson } from "../index.ts";

const input = process.argv[2] ?? '{"active":true}';
const value = parseJson(input);

if (!value) {
  throw new Error("Expected valid JSON input");
}

console.log(JSON.stringify({ type: value.tag }));
