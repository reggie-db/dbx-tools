/**
 * Root Oxlint configuration and lint tasks.
 *
 * Projen ships no Oxlint component, so this one owns `.oxlintrc.json`, the
 * `oxlint`/`oxlint-tsgolint` dev dependencies, and the `lint`/`lint:fix` tasks.
 * Oxlint lints the whole tree in one process (type-aware rules included), so
 * there is no per-package task splitting or lint cache to manage.
 *
 * Rules Oxlint does not implement natively live in the engine's JS plugin
 * (`@dbx-tools/projen/oxlint-plugin`, see `oxlint/plugin.js`) under the
 * `dbx-tools/` prefix.
 */

import { Component, JsonFile, type Project, type Task, type javascript } from "projen";

/** Generated Oxlint configuration file. */
export const OXLINT_CONFIG_FILE = ".oxlintrc.json";
/** Package specifier of the engine's Oxlint JS plugin. */
export const OXLINT_PLUGIN_SPECIFIER = "@dbx-tools/projen/oxlint-plugin";
/** Rule prefix of the engine's Oxlint JS plugin. */
export const OXLINT_PLUGIN_NAME = "dbx-tools";
/** Oxlint packages added to the root's dev dependencies. */
export const OXLINT_DEV_DEPS = ["oxlint@^1.99.0", "oxlint-tsgolint@^7.1.2000"] as const;

/** Rule severity, optionally followed by rule options. */
export type OxlintRuleSetting = "off" | "warn" | "error" | readonly unknown[];

/** File-scoped rule settings, applied in declaration order. */
export interface OxlintOverride {
  /** Globs, relative to the config file, the override applies to. */
  readonly files: readonly string[];
  /** Globs excluded from this override (they are still linted). */
  readonly excludeFiles?: readonly string[];
  /** Rule settings for the matched files. */
  readonly rules: Readonly<Record<string, OxlintRuleSetting>>;
}

/** Options for {@link Oxlint}. */
export interface OxlintOptions {
  /** Paths, relative to the project root, that `lint` checks. */
  readonly dirs: readonly string[];
  /** Additional ignore globs beyond `.gitignore` and the defaults. */
  readonly ignorePatterns?: readonly string[];
  /** Enable type-aware rules through `oxlint-tsgolint`. Defaults to true. */
  readonly typeAware?: boolean;
}

/** Native Oxlint plugins enabled for every root. */
const PLUGINS = ["eslint", "typescript", "unicorn", "oxc", "import"] as const;

/** Ignore globs every root applies; Oxlint already honours `.gitignore`. */
const DEFAULT_IGNORE_PATTERNS = [
  "**/*.js",
  "**/*.cjs",
  "**/*.mjs",
  "**/*.d.ts",
  "**/*.generated.ts",
  "**/coverage/**",
] as const;

/**
 * Engine lint policy. Type-aware rules (`no-floating-promises`, `return-await`,
 * `dot-notation`) require `typeAware`.
 */
const DEFAULT_RULES: Readonly<Record<string, OxlintRuleSetting>> = {
  curly: ["error", "multi-line", "consistent"],
  "typescript/no-require-imports": "error",
  "typescript/no-floating-promises": "error",
  "typescript/return-await": "error",
  "typescript/dot-notation": "error",
  "import/no-duplicates": "error",
  [`${OXLINT_PLUGIN_NAME}/no-relative-packages`]: "error",
  [`${OXLINT_PLUGIN_NAME}/no-self-package-imports`]: "error",
  // Monorepo tooling legitimately imports dev dependencies from source.
  [`${OXLINT_PLUGIN_NAME}/no-extraneous-dependencies`]: [
    "error",
    { devDependencies: true, optionalDependencies: false, peerDependencies: true },
  ],
};

/** Root Oxlint configuration plus `lint` and `lint:fix` tasks. */
export class Oxlint extends Component {
  /** The Oxlint component attached to `project`, if any. */
  public static of(project: Project): Oxlint | undefined {
    return project.components.find((component): component is Oxlint => component instanceof Oxlint);
  }

  /** Check-only lint task. */
  public readonly lintTask: Task;
  /** Explicit mutating lint task. */
  public readonly fixTask: Task;

  private readonly rules: Record<string, OxlintRuleSetting> = { ...DEFAULT_RULES };
  private readonly overrides: OxlintOverride[] = [];
  private readonly ignorePatterns: string[];
  private readonly lintPatterns: string[];

  public constructor(project: javascript.NodeProject, options: OxlintOptions) {
    super(project);
    project.addDevDeps(...OXLINT_DEV_DEPS);
    this.lintPatterns = [...options.dirs];
    this.ignorePatterns = [...DEFAULT_IGNORE_PATTERNS, ...(options.ignorePatterns ?? [])];
    const typeAware = options.typeAware ?? true;

    new JsonFile(project, OXLINT_CONFIG_FILE, {
      allowComments: true,
      obj: () => ({
        $schema: "./node_modules/oxlint/configuration_schema.json",
        plugins: [...PLUGINS],
        // Only the configured rules run; Oxlint's default category stays opt-in.
        categories: { correctness: "off" },
        jsPlugins: [OXLINT_PLUGIN_SPECIFIER],
        options: { typeAware },
        ignorePatterns: [...this.ignorePatterns],
        rules: { ...this.rules },
        ...(this.overrides.length > 0 ? { overrides: [...this.overrides] } : {}),
      }),
    });

    this.lintTask = project.addTask("lint", {
      description: "Lint the codebase with Oxlint",
    });
    this.fixTask = project.addTask("lint:fix", {
      description: "Apply Oxlint fixes across the codebase",
      exec: "bun run lint -- --fix",
    });
  }

  /** Write the final lint paths once every caller has added theirs. */
  public override preSynthesize(): void {
    this.lintTask.reset();
    this.lintTask.execArgs(["oxlint", ...this.lintPatterns], { receiveArgs: true });
  }

  /** Paths `lint` checks. */
  public get patterns(): readonly string[] {
    return [...this.lintPatterns];
  }

  /** Lint an additional path. */
  public addLintPattern(pattern: string): void {
    if (!this.lintPatterns.includes(pattern)) this.lintPatterns.push(pattern);
  }

  /** Ignore an additional glob. */
  public addIgnorePattern(pattern: string): void {
    if (!this.ignorePatterns.includes(pattern)) this.ignorePatterns.push(pattern);
  }

  /** Set root rule severities and options. */
  public addRules(rules: Readonly<Record<string, OxlintRuleSetting>>): void {
    Object.assign(this.rules, rules);
  }

  /** Append a file-scoped override; later overrides win. */
  public addOverride(override: OxlintOverride): void {
    this.overrides.push(override);
  }
}
