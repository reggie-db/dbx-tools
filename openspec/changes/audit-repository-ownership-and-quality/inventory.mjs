import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { format, resolveConfig } from "prettier";

const root = process.cwd();
const artifactRoot = "openspec/changes/audit-repository-ownership-and-quality";
const reviewFilename = "reviews.md";
const output = resolve(root, artifactRoot);
const markdownOptions = {
  ...(await resolveConfig(`${output}/coverage.md`)),
  parser: "markdown",
};
const git = (...arguments_) =>
  execFileSync("git", arguments_, { cwd: root, encoding: "utf8" }).trim();
const tracked = git("ls-files", "-z").split("\0").filter(Boolean);
const untracked = git("ls-files", "--others", "--exclude-standard", "-z")
  .split("\0")
  .filter(Boolean);
const paths = [...new Set([...tracked, ...untracked])].sort();
const trackedPaths = new Set(tracked);
const rootManifest = JSON.parse(readFileSync("package.json", "utf8"));
const manifests = paths.filter(
  (path) => path.endsWith("/package.json") && !path.includes("/fixtures/"),
);
const packages = manifests
  .filter((path) => existsSync(path))
  .map((path) => ({ path: dirname(path), ...JSON.parse(readFileSync(path, "utf8")) }))
  .sort((left, right) => right.path.length - left.path.length);
const classify = (path) => {
  const owner = packages.find((candidate) => path.startsWith(`${candidate.path}/`));
  if (owner) return owner.path;
  const python = path.match(/^packages\/py\/[^/]+/);
  if (python) return python[0];
  if (path.startsWith("docs/")) return `docs/${path.split("/")[1]}`;
  for (const directory of ["openspec", "projenrc", "scripts", ".github", "branding"]) {
    if (path.startsWith(`${directory}/`)) return directory;
  }
  return "root";
};
const provenance = (path) => {
  if (path.startsWith(`${artifactRoot}/`)) return "audit-artifact-no-self-fingerprint";
  if (path.includes("/_generated/") || path.endsWith("/runtime.js")) {
    return "derived-owner-review";
  }
  if (path.includes("/postgraph/")) return "upstream-vendor-boundary";
  if (
    path.startsWith(".projen/") ||
    path.includes("/.projen/") ||
    /(?:^|\/)index(?:\.[\w.-]+)?\.ts$/.test(path) ||
    /(?:^|\/)(?:package\.json|tsconfig[^/]*\.json)$/.test(path)
  )
    return "derived-owner-review";
  return "source";
};
const rows = paths.map((path) => {
  const exists = existsSync(path);
  return {
    path,
    unit: classify(path),
    provenance: provenance(path),
    state: `${trackedPaths.has(path) ? "tracked" : "untracked"}${exists ? "" : "-deleted"}`,
    sha256: path.startsWith(`${artifactRoot}/`)
      ? "-"
      : createHash("sha256")
          .update(exists ? readFileSync(path) : "deleted")
          .digest("hex"),
  };
});
if (new Set(rows.map((row) => row.path)).size !== paths.length) {
  throw new Error("Inventory paths are not uniquely assigned");
}
const missingWorkspaces = rootManifest.workspaces.filter(
  (workspace) => !packages.some((candidate) => candidate.path === workspace),
);
if (missingWorkspaces.length)
  throw new Error(`Missing workspaces: ${missingWorkspaces.join(", ")}`);
writeFileSync(
  `${output}/inventory.tsv`,
  [
    "path\tunit\tprovenance\tstate\tsha256",
    ...rows.map((row) => Object.values(row).join("\t")),
    "",
  ].join("\n"),
);
const sourceOwner = (path) => {
  if (path === "projen") return ".projenrc.ts / projen/src";
  if (
    path === "packages/demo" ||
    path.startsWith("packages/js/cli/") ||
    path.startsWith("packages/js/ui/")
  ) {
    return "projenrc/packages/cli-ui.ts";
  }
  return path.startsWith("packages/js/shared/")
    ? "projenrc/packages/shared.ts"
    : "projenrc/packages/node.ts";
};
const dependencyList = (dependencies = {}) =>
  Object.entries(dependencies)
    .map(
      ([name, version]) =>
        `${name}@${version === "catalog:" ? rootManifest.catalog[name] : version}`,
    )
    .join(", ") || "None";
writeFileSync(
  `${output}/owners.md`,
  await format(
    [
      "# Owner Graph",
      "",
      "Snapshot: December 6, 2026. Generated from the current tracked and untracked manifests, including the new AppKit tunnel adapter. Manifests are views of the named Projen owner, not independent configuration sources. Installed runtime/API details were inspected for findings, not exhaustively for every external dependency.",
      "",
      "| Package / root | Declaration owner | Runtime dependencies | Peer dependencies (optional marked) | Development dependencies | Published exports |",
      "| --- | --- | --- | --- | --- | --- |",
      ...packages.map(
        (owner) =>
          `| \`${owner.name}\` / \`${owner.path}\` | \`${sourceOwner(owner.path)}\` | ${dependencyList(owner.dependencies)} | ${
            Object.entries(owner.peerDependencies ?? {})
              .map(
                ([name, version]) =>
                  `${name}@${version}${owner.peerDependenciesMeta?.[name]?.optional ? " (optional)" : ""}`,
              )
              .join(", ") || "None"
          } | ${dependencyList(owner.devDependencies)} | ${
            Object.keys(owner.publishConfig?.exports ?? owner.exports ?? {})
              .map((key) => `\`${key}\``)
              .join(", ") || "None"
          } |`,
      ),
      "",
      "## Non-JavaScript Owners",
      "",
      "- `packages/py/graphiti`: `projenrc/python.ts`, Graphiti patches, Python binding/sync owners; generated synced Graphiti and Postgraph boundaries remain distinct from repository compositions.",
      "- `packages/py/node-runtime`: `projenrc/python.ts`, runtime bundle builder and shim sources; generated `runtime.js` is derived output.",
      "- Root private package, task graph, catalog and uv workspace: `.projenrc.ts`, `projenrc/catalog.ts`, `projenrc/tasks.ts`, `projenrc/python.ts`; reusable behavior belongs to `projen/src` and `projen/tasks`.",
      "- Root/package docs and generated CLI/API/agent references: `docs/scripts`, owning READMEs/parsers/schemas; active change lifecycle: `openspec`.",
      "- `.github`/publication/deployment: `projenrc/release.ts` and existing reusable Projen release owners. Branding: `projenrc/branding.ts` and tracked branding inputs; the later user update includes dirty brand/generator work after owner review unless completely unfinished.",
      "",
      "## Contract Seams",
      "",
      "- Shared contracts -> runtime -> AppKit adapter -> UI/CLI consumers. Each producer schema/type owns its defaults, route strings and wire semantics; consumers derive subsets instead of mirroring it.",
      "- Host processes/filesystem/configuration: `@dbx-tools/core`; dependency-free browser utilities: `@dbx-tools/shared-core`; credential lifecycle: auth; outbound credential application: auth-fetch.",
      "- Tunnel transport/auth runtime: tunnel; native plugin/resource/cache mounting: appkit-tunnel; CLI route-store orchestration: consolidated CLI. Optional SMTP delivery does not make email a mandatory transport dependency.",
      "",
      "The graph accounts for declarations and exports; it does not claim every dependency edge has received behavioral or security review.",
      "",
    ].join("\n"),
    markdownOptions,
  ),
);
const reviewedPaths = new Map();
for (const line of readFileSync(`${output}/reviewed-paths.tsv`, "utf8")
  .trim()
  .split("\n")
  .slice(1)) {
  const [path, report, depth] = line.split("\t");
  if (existsSync(path)) reviewedPaths.set(path, { report, depth });
}
const units = [...new Set(rows.map((row) => row.unit))].sort();
const reviews = new Map(
  readFileSync(`${output}/${reviewFilename}`, "utf8")
    .split("\n")
    .filter((line) => line.startsWith("| `"))
    .map((line) => {
      const [unit, contract, behavior, tests, evidence] = line
        .split("|")
        .slice(1, -1)
        .map((cell) => cell.trim());
      return [unit.replaceAll("`", ""), { contract, behavior, tests, evidence }];
    }),
);
for (const unit of units) {
  if (!reviews.has(unit)) throw new Error(`Missing review disposition: ${unit}`);
}
const baselineArgument = process.argv.indexOf("--baseline");
const baselineFilename = baselineArgument < 0 ? undefined : process.argv[baselineArgument + 1];
const baseline = baselineFilename ? JSON.parse(readFileSync(baselineFilename, "utf8")) : undefined;
const baselineRows = new Map((baseline?.rows ?? []).map((row) => [row.path, row]));
const changed = baseline
  ? rows.filter((row) => row.sha256 !== "-" && baselineRows.get(row.path)?.sha256 !== row.sha256)
  : [];
const deleted = rows.filter((row) => row.state.endsWith("-deleted"));
const sourceReviewed = [...reviewedPaths].filter(
  ([path, record]) =>
    /\.(?:ts|tsx|py|mjs)$/.test(path) &&
    !path.includes("/test/") &&
    !path.includes("/tests/") &&
    record.depth === "full-body",
).length;
const reportHashes = [reviewFilename, "reviewed-paths.tsv", "preservation.md"];
writeFileSync(
  `${output}/coverage.md`,
  await format(
    [
      "# Coverage",
      "",
      "Snapshot: December 6, 2026. Every repository unit now has a contract, behavior/security, and test/documentation disposition backed by the semantic reviews in reviews.md. Review depth is risk-focused, not an assertion that every source/test line or historical document body was reread. Generated and vendored code is reviewed through its owner and consumer boundaries.",
      "",
      `- Revision: \`${git("rev-parse", "HEAD")}\`. Inventory: **${tracked.length} tracked paths + ${untracked.length} relevant untracked paths = ${rows.length} uniquely mapped paths**, **${units.length} coverage units**, **${rootManifest.workspaces.length} declared JavaScript workspaces**, **two Python packages**. Unmapped paths: **0**. Missing workspace manifests: **0**.`,
      `- \`packages/js/node/appkit-tunnel\` is included through its manifest/source and root workspace declaration. Deleted tracked source is retained as **${deleted.length} tombstones**, not silently omitted.`,
      `- Reports explicitly identify **${sourceReviewed} full-body source file reads** and **${reviewedPaths.size} existing source/test/doc/manifest paths with named review depth**. Node and AppKit lists are conservatively targeted unless a report explicitly states full-body. This is a lower bound, not a line-by-line review count.`,
      `- Unit review dispositions: **${reviews.size}/${units.length}**. This is not a count of exhaustive full-body units. Unimplemented findings and unverified live/platform scenarios remain explicit in findings.md and reviews.md.`,
      "- Concurrent fixes were integrated and rereviewed. preservation.md reconstructs the original 36 tracked dirty files and records the unrecoverable initial untracked-content fingerprint gap. Audit artifacts use `-` fingerprints to avoid self-reference.",
      "",
      "## Dimension Legend",
      "",
      "- `targeted`: cited source-body sections/contracts were read; other sections remain pending.",
      "- `screened`: manifests/exports/search/inventory only; not semantic review.",
      "- `sampled`: named adjacent tests/docs were read or run, not every test/document.",
      "- `blocked`: a named validation blocker exists; it does not erase source review.",
      "- `pending`: no evidence for the whole required dimension. `not-applicable` is used only with a dimension-specific reason, never to exempt a package.",
      "",
      "## Unit Matrix",
      "",
      "The exact per-file mapping/fingerprint is in `inventory.tsv`; package/dependency/export and generation ownership is in `owners.md`. Counts include source, tests, docs, and derived output; no LOC reduction is inferred.",
      "",
      "| Unit | Paths | Contract / owner | Behavior / security | Tests / docs | Status / evidence |",
      "| --- | --- | --- | --- | --- | --- |",
      ...units.map((unit) => {
        const unitRows = rows.filter((row) => row.unit === unit);
        const review = reviews.get(unit);
        return `| \`${unit}\` | ${unitRows.length} | ${review.contract} | ${review.behavior} | ${review.tests} | reviewed: ${review.evidence.replace("](#", `](${reviewFilename}#`)} |`;
      }),
      "",
      "## Named File Review Depth",
      "",
      "Paths describe the extant source at this report snapshot. Moved/deleted old tunnel paths are tracked in the inventory and split report rather than counted as current full-body reads.",
      "",
      "| Path | Report | Depth |",
      "| --- | --- | --- |",
      ...[...reviewedPaths]
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([path, record]) => `| \`${path}\` | ${record.report} | ${record.depth} |`),
      "",
      "## Changed Since Initial Inventory",
      "",
      baseline
        ? `Compared with initial ${baseline.tracked}-tracked/${baseline.untracked}-untracked inventory at the same revision: **${changed.length} non-artifact paths changed or were added**. The baseline is local \`${baselineFilename}\`; it is not a durable external verification service. This comparison does not mark changed units re-reviewed.`
        : "No baseline argument supplied; do not claim changed-since-review verification from this generation.",
      "",
      "| Unit | Changed/added paths |",
      "| --- | --- |",
      ...units
        .map((unit) => [unit, changed.filter((row) => row.unit === unit).length])
        .filter(([, count]) => count)
        .map(([unit, count]) => `| \`${unit}\` | ${count} |`),
      "",
      "## Exclusions And Derived Ownership",
      "",
      "- Git-ignored dependency installs, caches, build output, credential files, local worktrees and user skill copies are excluded. Tracked generated files stay inventoried, but require owner/freshness review rather than pretending generated-body reading establishes source ownership.",
      "- Generated `_generated` Python source and runtime bundles: generator/sync/shim owners; Postgraph vendor boundary: source provenance plus local adapters/tests. No blanket vendor correctness claim.",
      "- Audit artifacts remain mapped but deliberately have no content fingerprint, avoiding recursive inventory/report fingerprint drift.",
      "- Existing dirty AppKit-generator/brand files remain inventoried. The later user update includes all dirty work unless completely unfinished; their integrated owner reviews/tests them for release inclusion. Bounded worker edit exclusions do not automatically exclude those changes from release.",
      "- The literal local `~/.codex` skill-copy paths reported by the initial slop scan are ignored (verified with git check-ignore), not tracked product findings. Final configured-scan scope needs rechecking in the validated release snapshot.",
      "- `shared/genie-code` has no active manifest and no tracked source in this inventory; leftover generated/cache directories are not a new workspace or silent deletion target.",
      "",
      "## Explicit Review Limits",
      "",
      "- No assertion of every-line manual review, exhaustive test-body reading, complete third-party implementation review, or fresh live verification of all optional integrations.",
      "- Windows ACL/native service-manager behavior, live Azure FRP, PostgreSQL replica rate limiting and authenticated multi-principal UI scenarios were not exercised in this follow-up.",
      "- PythonMonkey fetch/subprocess gaps, broader config manifests, archive metadata, and candidate caches have explicit follow-up owners. Unit review completion does not mean these findings are fixed.",
      "- Full root suites were verified for 0.11.29. Follow-up source uses focused checks at the user's request; evidence.md records its separate release/deployment results. Earlier broad-suite success is not attributed to the new edits.",
      "- Historical original untracked bytes cannot be reconstructed from the surviving initial status/patch. Both original untracked tunnel source/test paths are now tracked and reviewed; exact original-byte preservation is not claimed.",
      "",
      "## Consumed Report Fingerprints",
      "",
      "| Local report | SHA-256 |",
      "| --- | --- |",
      ...reportHashes.map(
        (filename) =>
          `| \`${filename}\` | \`${createHash("sha256")
            .update(readFileSync(`${output}/${filename}`))
            .digest("hex")}\` |`,
      ),
      "",
      "Reproduce from the checkout with `bun openspec/changes/audit-repository-ownership-and-quality/inventory.mjs`. Review dispositions and named depth now come from committed artifacts, not temporary reports. An optional `--baseline <snapshot.json>` accepts a separately preserved source snapshot. This only regenerates this change's inventory, owner graph and coverage; it is not a repository analyzer or a synthesis task.",
      "",
    ].join("\n"),
    markdownOptions,
  ),
);
console.log(
  JSON.stringify({
    tracked: tracked.length,
    untracked: untracked.length,
    paths: rows.length,
    units: units.length,
    workspaces: rootManifest.workspaces.length,
    fullBodySourceReads: sourceReviewed,
    namedReviewPaths: reviewedPaths.size,
    changedPaths: changed.length,
    unmapped: 0,
  }),
);
