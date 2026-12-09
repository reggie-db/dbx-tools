/** Packaged deck-authoring skill mounts. */
import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { LocalSkillDirectoryMount } from "@dbx-tools/appkit-mastra";

/** Default agent-workspace path for packaged slides authoring guidance. */
export const SLIDES_SKILLS_MOUNT = "/.dbx-tools/skills";

/** Return the packaged slides authoring skill tree for Mastra local skills. */
export function slidesSkillMounts(): LocalSkillDirectoryMount[] {
  return [{ root: slidesSkillsRoot(), mountPath: SLIDES_SKILLS_MOUNT }];
}

function slidesSkillsRoot(): string {
  const moduleDirectory = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    resolve(moduleDirectory, "../skills"),
    resolve(moduleDirectory, "../../skills"),
  ];
  const root = candidates.find((candidate) => existsSync(candidate));
  if (!root) throw new Error("Packaged slides skills are unavailable");
  return root;
}
