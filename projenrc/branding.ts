/** Canonical branding generation and repository ignore configuration. */

import { resolve } from "node:path";
import { bunExecutable, spawnSync } from "@dbx-tools/core";
import type { projectJs } from "@dbx-tools/projen";
import { Component } from "projen";

/** Copy canonical branding into published package trees after synthesis. */
class BrandPackageAssets extends Component {
  /** Refresh package-local brand copies after generated manifests are available. */
  public override postSynthesize(): void {
    spawnSync(
      bunExecutable(),
      [resolve(this.project.outdir, "branding/generate-package-assets.mjs")],
      { check: true },
    );
  }
}

/** Configure generated branding assets and local-only branding paths. */
export function configureBranding(root: projectJs.DBXToolsNodeProject): void {
  root.gitignore.addPatterns(
    "/branding/*/",
    "!/branding/assets/",
    "/branding/brand-package.json",
    "/branding/references/",
  );
  new BrandPackageAssets(root);
}
