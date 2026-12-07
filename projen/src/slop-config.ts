/** AI-SLOP Detector configuration generated from a project's in-memory ignore rules. */

import { Component, YamlFile, type IgnoreFile, type Project } from "projen";

/** Options for generated AI-SLOP Detector configuration. */
export interface SlopConfigOptions {
  /** Additional detector-only ignore patterns appended after `.gitignore`. */
  readonly ignore?: readonly string[];
  /** Python or JavaScript import roots accepted when dependency metadata is unavailable. */
  readonly phantomImportAllowlist?: readonly string[];
  /** Detector pattern overrides written verbatim. */
  readonly patterns?: Readonly<Record<string, unknown>>;
}

interface IgnoreFileState {
  readonly _patterns: readonly string[];
}

function detectorPattern(pattern: string): string {
  const anchored = pattern.startsWith("/");
  const normalized = pattern.replace(/^\//, "");
  const directory = normalized.endsWith("/");
  const anywhere = !anchored && !normalized.replace(/\/$/, "").includes("/");
  return `${anywhere ? "**/" : ""}${normalized}${directory ? "**" : ""}`;
}

/** Generate `.slopconfig.yaml` while mirroring the final in-memory `.gitignore`. */
export class SlopConfig extends Component {
  public constructor(project: Project, options: SlopConfigOptions = {}) {
    super(project);
    new YamlFile(project, ".slopconfig.yaml", {
      editGitignore: false,
      obj: {
        version: "2.0",
        ignore: () => [
          ...new Set([...this.gitignorePatterns(project.gitignore), ...(options.ignore ?? [])]),
        ],
        ...(options.phantomImportAllowlist?.length
          ? { phantom_import_allowlist: options.phantomImportAllowlist }
          : {}),
        ...(options.patterns ? { patterns: options.patterns } : {}),
      },
    });
  }

  private gitignorePatterns(gitignore: IgnoreFile): string[] {
    const patterns = (gitignore as unknown as IgnoreFileState)._patterns;
    if (!Array.isArray(patterns)) {
      throw new Error("Projen IgnoreFile no longer exposes its in-memory patterns");
    }
    return patterns.filter((pattern) => !pattern.startsWith("!")).map(detectorPattern);
  }
}
