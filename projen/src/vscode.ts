/**
 * Root `.vscode/*` files: settings, extension recommendations, and tasks.
 *
 * Prettier is Projen's built-in component. Projen has no native tasks.json
 * component, so a `JsonFile` emits the focused folder-open watcher.
 */
import { JsonFile, javascript } from "projen";

/** Configure the native Projen VS Code component and the unsupported tasks file. */
export function configureVsCode(scope: javascript.NodeProject): void {
  const editor = scope.vscode;
  if (!editor) return;
  editor.settings.addSettings({
    "typescript.tsdk": "node_modules/typescript/lib",
    "typescript.preferences.importModuleSpecifier": "non-relative",
    "javascript.preferences.importModuleSpecifier": "non-relative",
    "editor.formatOnSave": true,
    "editor.defaultFormatter": "esbenp.prettier-vscode",
    "editor.codeActionsOnSave": {
      "source.fixAll.eslint": "explicit",
    },
    "[python]": {
      "editor.defaultFormatter": "charliermarsh.ruff",
      "editor.formatOnSave": true,
      "editor.codeActionsOnSave": {
        "source.fixAll.ruff": "explicit",
      },
    },
    "notebook.formatOnSave.enabled": true,
    "notebook.defaultFormatter": "charliermarsh.ruff",
    "files.watcherExclude": {
      "**/node_modules/**": true,
      "**/dist/**": true,
    },
    "search.exclude": {
      "**/.prettierrc.json": true,
      "**/.eslintrc.json": true,
      "docs/**/archived/**": true,
    },
  });
  editor.extensions.addRecommendations(
    "esbenp.prettier-vscode",
    "dbaeumer.vscode-eslint",
    "charliermarsh.ruff",
  );

  new JsonFile(scope, ".vscode/tasks.json", {
    marker: false,
    readonly: true,
    obj: {
      version: "2.0.0",
      tasks: [
        {
          label: "sync",
          detail: "focused sync watch - update generated sources and resynthesize when required",
          type: "shell",
          command: "bun run sync -- --watch --no-initial-synthesis",
          isBackground: true,
          problemMatcher: [],
          runOptions: { runOn: "folderOpen" },
          presentation: {
            reveal: "always",
            panel: "dedicated",
            group: "projen",
          },
        },
        {
          label: "synth",
          detail: "projen - synthesize all generated config",
          type: "shell",
          command: "bun run default",
          problemMatcher: [],
        },
      ],
    },
  });
}
