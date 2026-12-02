import { readJsonFile, writeJsonFile } from "@dbx-tools/core";
import { z } from "zod";
import { CliServiceDefinitionSchema, type CliServiceDefinition } from "./definition.ts";

const InstalledCliServiceDefinitionSchema = CliServiceDefinitionSchema.unwrap()
  .extend({
    hostExecutable: z
      .string()
      .min(1)
      .optional()
      .describe("Installed service host executable. Absent on legacy installations."),
  })
  .readonly();

export type InstalledCliServiceDefinition = z.infer<typeof InstalledCliServiceDefinitionSchema>;

export async function readServiceDefinition(path: string): Promise<InstalledCliServiceDefinition> {
  return InstalledCliServiceDefinitionSchema.parse(await readJsonFile(path));
}

export async function writeServiceDefinition(
  path: string,
  definition: CliServiceDefinition & { readonly hostExecutable: string },
): Promise<void> {
  const parsed = InstalledCliServiceDefinitionSchema.parse(definition);
  await writeJsonFile(path, parsed, {
    atomic: true,
    createDirectory: true,
    mode: 0o600,
  });
}
