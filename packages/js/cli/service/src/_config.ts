import { readJsonFile, writeJsonFile } from "@dbx-tools/core";
import { z } from "zod";
import { CliServiceDefinitionSchema, type CliServiceDefinition } from "./definition.ts";
import { CliServiceInstallationSchema } from "./installation.ts";

const InstalledCliServiceDefinitionSchema = CliServiceDefinitionSchema.unwrap()
  .extend({
    hostExecutable: z
      .string()
      .min(1)
      .optional()
      .describe("Installed service host executable. Absent on legacy installations."),
    installation: CliServiceInstallationSchema.optional().describe(
      "Saved rebuild inputs. Absent on installations created before receipt support.",
    ),
  })
  .readonly();

export type InstalledCliServiceDefinition = z.infer<typeof InstalledCliServiceDefinitionSchema>;

export async function readServiceDefinition(path: string): Promise<InstalledCliServiceDefinition> {
  return InstalledCliServiceDefinitionSchema.parse(await readJsonFile(path));
}

export async function writeServiceDefinition(
  path: string,
  definition: CliServiceDefinition &
    Required<Pick<InstalledCliServiceDefinition, "hostExecutable">> &
    Pick<InstalledCliServiceDefinition, "installation">,
): Promise<void> {
  const parsed = InstalledCliServiceDefinitionSchema.parse(definition);
  await writeJsonFile(path, parsed, {
    atomic: true,
    createDirectory: true,
    mode: 0o600,
  });
}
