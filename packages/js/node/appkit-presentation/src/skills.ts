import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { LocalSkillDirectoryMount } from "@dbx-tools/appkit-mastra";

/** Default agent-workspace mount for presentation authoring and design skills. */
export const PRESENTATION_SKILLS_MOUNT = "/.dbx-tools/presentation-skills";

/** Locate packaged presentation skills in source and published package layouts. */
export function presentationSkillMounts(): LocalSkillDirectoryMount[] {
  const moduleDirectory = dirname(fileURLToPath(import.meta.url));
  const root = [
    resolve(moduleDirectory, "../skills"),
    resolve(moduleDirectory, "../../skills"),
  ].find((candidate) => existsSync(candidate));
  if (!root) throw new Error("Packaged presentation skills are unavailable.");
  return [{ root, mountPath: PRESENTATION_SKILLS_MOUNT }];
}
