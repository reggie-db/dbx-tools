/** Repository ignore rules and scanner configuration. */

import { projectJs, SlopConfig } from "@dbx-tools/projen";

import { configureBranding } from "./branding.ts";

/** Configure generated-directory ignores, branding, and AI-SLOP Detector policy. */
export function configureRepository(root: projectJs.DBXToolsNodeProject): void {
  root.gitignore.addPatterns(
    ".claude/worktrees/",
    ".claude/settings.local.json",
    ".codex/",
    ".docs-build/",
    ".astro/",
    ".home/",
    ".kanna/",
    "test-results/",
    "**/.logs/",
  );
  root.gitignore.include("/vendor/turboslide-engine/*/dist");
  root.gitignore.include("/vendor/turboslide-engine/*/dist/**");
  configureBranding(root);

  new SlopConfig(root, {
    ignore: ["**/_generated/**", "packages/py/graphiti/src/dbx_tools/graphiti/postgraph/**"],
    phantomImportAllowlist: ["dbx_tools", "pytest", "pythonmonkey", "starlette"],
    patterns: {
      disabled: ["function_clone_cluster"],
      god_function: {
        domain_overrides: [
          {
            function_pattern: "add_memory_sync",
            complexity_threshold: 10,
            lines_threshold: 80,
            reason: "Public tool signature, field documentation, and typed forwarding",
          },
        ],
      },
    },
  });
}
