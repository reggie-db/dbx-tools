import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { findFilesSync } from "@dbx-tools/path";
import { escapeRegExp } from "@dbx-tools/shared-core";
import {
  discoverJavaScriptPackages,
  discoverPythonPackages,
  discoverRepositoryPackages,
  packageReadmeIssues,
  proseParagraphs,
  stripLeadingH1,
  summaryText,
  walk,
  withBasePath,
  yamlString,
} from "./repository-docs.mjs";
import { GUIDE_ORDER } from "./site-config.mjs";

const fixtures = [];

afterEach(() => {
  for (const fixture of fixtures.splice(0)) {
    rmSync(fixture, { recursive: true, force: true });
  }
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "repository-docs-"));
  fixtures.push(root);
  mkdirSync(join(root, "packages/js/ui/widget"), { recursive: true });
  writeFileSync(
    join(root, "packages/js/ui/widget/package.json"),
    JSON.stringify({ name: "@dbx-tools/ui-widget" }),
  );
  writeFileSync(join(root, "packages/js/ui/widget/README.md"), "# Widget\n\nWidget docs.\n");
  mkdirSync(join(root, "packages/js/ui/private"), { recursive: true });
  writeFileSync(
    join(root, "packages/js/ui/private/package.json"),
    JSON.stringify({ name: "@dbx-tools/ui-private", private: true }),
  );
  mkdirSync(join(root, "packages/py/core"), { recursive: true });
  writeFileSync(
    join(root, "packages/py/core/pyproject.toml"),
    '[project]\nname = "dbx-tools-core"\n',
  );
  writeFileSync(join(root, "packages/py/core/README.md"), "# Core\n\nCore docs.\n");
  return root;
}

describe("repository docs catalogue", () => {
  it("validates published package READMEs without generating or building documentation", () => {
    const root = fileURLToPath(new URL("../../", import.meta.url));
    const packages = discoverRepositoryPackages(root);
    assert.ok(packages.length > 0, "the repository package catalogue must not be empty");
    const issues = packages.flatMap((pkg) =>
      packageReadmeIssues(readFileSync(pkg.readme, "utf8")).map(
        (issue) => `${pkg.relDir}/README.md: ${issue}`,
      ),
    );
    assert.deepEqual(issues, []);
  });

  it("lists every task guide once, in the published order", () => {
    const root = fileURLToPath(new URL("../../", import.meta.url));
    const guideSlugs = new Set(GUIDE_ORDER);
    const guideLinks = (markdown) =>
      [...markdown.matchAll(/\]\((?:docs\/)?([a-z0-9-]+)\.md\)/g)]
        .map((match) => match[1])
        .filter((slug) => guideSlugs.has(slug));

    const docsIndex = readFileSync(join(root, "docs/README.md"), "utf8");
    assert.deepEqual(
      guideLinks(docsIndex),
      GUIDE_ORDER,
      "docs/README.md must list every task guide once in GUIDE_ORDER",
    );

    const rootReadme = readFileSync(join(root, "README.md"), "utf8");
    const chooseSection = rootReadme
      .split(/^## /m)
      .find((section) => section.startsWith("Choose what to build"));
    assert.ok(chooseSection, "the root README must keep a Choose what to build section");
    assert.deepEqual(
      guideLinks(chooseSection),
      GUIDE_ORDER,
      "the root README must list every task guide once in GUIDE_ORDER",
    );
  });

  it("discovers one shared JavaScript and Python package set", () => {
    const root = fixture();
    assert.deepEqual(
      discoverJavaScriptPackages(root).map((pkg) => pkg.slug),
      ["ui-widget"],
    );
    assert.deepEqual(
      discoverPythonPackages(root).map((pkg) => pkg.name),
      ["dbx-tools-core"],
    );
    assert.deepEqual(
      discoverRepositoryPackages(root).map((pkg) => pkg.group),
      ["python", "ui"],
    );
  });

  it("shares summary and base-path behavior", () => {
    assert.equal(summaryText("# Title\n\nUse [`Widget`](./widget.md) now."), "Use Widget now.");
    assert.equal(withBasePath("/docs", "/api/widget/"), "/docs/api/widget/");
    assert.equal(withBasePath("/docs", "/docs/api/widget/"), "/docs/api/widget/");
    assert.equal(stripLeadingH1("# Title\n\nBody\n"), "Body\n");
    assert.equal(yamlString('A "title"'), '"A \\"title\\""');
    assert.equal(new RegExp(`^${escapeRegExp("a+b")}$`).test("a+b"), true);
  });

  it("reports package guides that are too thin for the docs site", () => {
    assert.deepEqual(packageReadmeIssues("# Widget\n\nShort.\n"), [
      "open with a useful summary of at least 40 characters",
      "include at least two task-oriented H2 sections",
      "include at least one runnable usage example",
    ]);
    assert.deepEqual(
      packageReadmeIssues(
        [
          "# Widget",
          "",
          "Build useful widgets without repeating application setup or transport code.",
          "",
          "## Quick Start",
          "",
          "```ts",
          "createWidget();",
          "```",
          "",
          "## Choose A Mode",
          "",
          "Pick the mode that matches the application.",
        ].join("\n"),
      ),
      [],
    );
  });

  it("reports delayed examples and repository-policy prose", () => {
    const preamble = Array.from({ length: 22 }, (_, index) => `Detail ${index + 1}.`).join("\n");
    assert.deepEqual(
      packageReadmeIssues(
        [
          "# Widget",
          "",
          "Import this package when an application needs widgets without repeated setup.",
          "",
          "## Why Use This Over Native Widgets",
          "",
          "This package owns widget policy. The host does not own it.",
          preamble,
          "",
          "```ts",
          "createWidget();",
          "```",
          "",
          "## Options",
          "",
          "Configure the widget for the host application.",
        ].join("\n"),
      ),
      [
        "show the first runnable usage example within the first 20 lines",
        "describe the user task directly instead of saying 'Import this package when'",
        "move repository ownership policy out of the user guide",
        "use a task or decision heading instead of a defensive 'Why' heading",
      ],
    );
  });

  it("reports wall-of-text prose but ignores fenced code and list continuations", () => {
    const longParagraph = Array.from({ length: 121 }, () => "word").join(" ");
    const longCode = Array.from({ length: 220 }, () => "code").join(" ");
    const markdown = [
      "# Widget",
      "",
      "Build useful widgets without repeated application setup or transport code.",
      "",
      "## Quick start",
      "",
      "```ts",
      longCode,
      "```",
      "",
      "## Configure behavior",
      "",
      "- Choose a mode and retain the wrapped details.",
      `  ${longCode}`,
      "",
      longParagraph,
    ].join("\n");

    assert.deepEqual(proseParagraphs(markdown).at(-1), longParagraph);
    assert.deepEqual(packageReadmeIssues(markdown), [
      "split prose paragraphs longer than 120 words (found 121)",
    ]);
  });

  it("rejects standalone API-map tables", () => {
    const markdown = [
      "# Widget",
      "",
      "Build useful widgets without repeated application setup or transport code.",
      "",
      "## Quick start",
      "",
      "```ts",
      "createWidget();",
      "```",
      "",
      "## API map",
      "",
      "| Use case | API |",
      "| --- | --- |",
      "| Create a widget | `createWidget()` |",
    ].join("\n");

    assert.deepEqual(packageReadmeIssues(markdown), [
      "link APIs where they are discussed instead of adding an API-map table",
    ]);
  });

  it("ignores hidden staging trees when discovering packages", () => {
    const root = fixture();
    mkdirSync(join(root, "packages/js/ui/widget/.tmp/native-packed/package"), { recursive: true });
    writeFileSync(
      join(root, "packages/js/ui/widget/.tmp/native-packed/package/package.json"),
      JSON.stringify({ name: "@dbx-tools/ui-widget" }),
    );
    writeFileSync(
      join(root, "packages/js/ui/widget/.tmp/native-packed/package/README.md"),
      "# Widget\n\nStaged copy.\n",
    );
    assert.deepEqual(
      discoverJavaScriptPackages(root).map((pkg) => pkg.relDir),
      ["packages/js/ui/widget"],
    );
  });

  it("lets callers skip generated output trees", () => {
    const root = fixture();
    mkdirSync(join(root, "packages/js/ui/widget/lib"), { recursive: true });
    writeFileSync(join(root, "packages/js/ui/widget/lib/index.js"), "generated\n");
    assert.equal(
      walk(join(root, "packages/js"), [], ["lib"]).some((file) => file.includes("/lib/")),
      false,
    );
  });
});

describe("agent instructions", () => {
  // Codex loads at most 32 KiB of project instructions and silently drops the rest.
  const repositoryRoot = fileURLToPath(new URL("../..", import.meta.url));
  const rootFile = join(repositoryRoot, "AGENTS.md");
  const instructionFiles = [
    ...findFilesSync("**/AGENTS.md", {
      cwd: repositoryRoot,
      dot: true,
      nodir: true,
      ignoreOptions: {
        git: true,
        test: false,
      },
    }),
  ].map((file) => join(repositoryRoot, file));
  const budgets = [
    [rootFile, 24 * 1024],
    ...instructionFiles.filter((path) => path !== rootFile).map((path) => [path, 8 * 1024]),
  ];

  it("uses repository ignore rules when discovering AGENTS.md files", () => {
    const root = fixture();
    mkdirSync(join(root, "ignored-worktree"), { recursive: true });
    writeFileSync(join(root, ".gitignore"), "ignored-worktree/\n");
    writeFileSync(join(root, "ignored-worktree/AGENTS.md"), "x".repeat(9 * 1024));

    assert.deepEqual(
      [
        ...findFilesSync("**/AGENTS.md", {
          cwd: root,
          dot: true,
          nodir: true,
          ignoreOptions: {
            git: true,
            test: false,
          },
        }),
      ],
      [],
    );
  });

  it("keeps every AGENTS.md within its byte budget", () => {
    for (const [file, limit] of budgets) {
      const size = Buffer.byteLength(readFileSync(file, "utf8"));
      assert.ok(
        size <= limit,
        `${file} is ${size} bytes; keep it under ${limit} (Codex truncates instructions at 32 KiB). Move package-scoped rules to a nested AGENTS.md.`,
      );
    }
  });
});
