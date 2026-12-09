import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { z } from "zod";

// Test-only, lossless subset of the released owner's generated artifact.
// No production schemas or tool inventory are maintained by this package.
const NativeContractFixtureSchema = z
  .object({
    source: z
      .object({
        release: z.string().describe("Release of the native contract owner."),
        sha256: z.string().describe("Digest of the complete native generated artifact."),
      })
      .describe("Pinned native source identity."),
    $defs: z
      .record(z.string(), z.record(z.string(), z.json()))
      .describe("Unmodified referenced native definitions."),
    inputSchemas: z
      .record(z.string(), z.record(z.string(), z.json()))
      .describe("Unmodified native tool input schemas."),
    outputSchemas: z
      .record(z.string(), z.record(z.string(), z.json()))
      .describe("Unmodified native tool output schemas."),
    resources: z.array(z.string()).describe("Native generated resource addresses."),
  })
  .describe("Offline fixture extracted from the native dbx-slides generated contract.");

export const nativeContract = NativeContractFixtureSchema.parse(
  JSON.parse(
    gunzipSync(await readFile(new URL("./native-mcp-tools.json.gz", import.meta.url))).toString(),
  ),
);

export function nativeInput(name: string) {
  const schema = nativeContract.inputSchemas[name];
  if (!schema) throw new Error(`Missing pinned native input schema: ${name}`);
  return z.fromJSONSchema({ ...schema, $defs: nativeContract.$defs });
}

export function nativeOutput(name: string) {
  const schema = nativeContract.outputSchemas[name];
  if (!schema) throw new Error(`Missing pinned native output schema: ${name}`);
  return z.fromJSONSchema({ ...schema, $defs: nativeContract.$defs });
}
