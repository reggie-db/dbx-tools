#!/usr/bin/env node
import { spawn } from "node:child_process";
import fs from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { mapConcurrent, sequence } from "@dbx-tools/shared-core";
import { addApiGuideLink, apiSymbolLinks, linkPackageGuideApi } from "./api-guide-links.mjs";
import { resolvePackageTypeScriptExports } from "./package-exports.mjs";
import {
  discoverJavaScriptPackages,
  discoverPythonPackages,
  groupTitle,
  posix,
  stripLeadingH1,
  summaryText,
  walk,
  withBasePath,
  yamlString,
} from "./repository-docs.mjs";
import { DOCS_NODE } from "./docs-toolchain.mjs";
import { docsSiteConfig } from "./site-config.mjs";
import { injectSchemaSection, schemaDocsMarkdown } from "./zod-docs.mjs";

const root = process.cwd();
const siteRoot = path.join(root, ".docs-build", "site");
const docsRoot = path.join(siteRoot, "src", "content", "docs");
const apiRoot = path.join(docsRoot, "api");
const publicRoot = path.join(siteRoot, "public");

const read = (p) => fs.readFileSync(p, "utf8");
const write = (p, text) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, text);
};
// Use the same route base as the README generator so absolute API links resolve
// under either the custom-domain root or a project-site subpath.
const { base } = docsSiteConfig();

function withBase(sitePath) {
  return withBasePath(base, sitePath);
}

/** Resolve one executable from the generated documentation site's dependencies. */
function packageBinary(packageName, binaryName) {
  const packageRoot = path.join(siteRoot, "node_modules", packageName);
  const manifest = JSON.parse(read(path.join(packageRoot, "package.json")));
  const relative = typeof manifest.bin === "string" ? manifest.bin : manifest.bin?.[binaryName];
  if (typeof relative !== "string" || relative.length === 0) {
    throw new Error(`${packageName} does not declare the ${binaryName} binary`);
  }
  return path.resolve(packageRoot, relative);
}

/**
 * Every PUBLISHED package under `packages/js/` that has a TypeScript export.
 *
 * `private: true` manifests are skipped for the same reason the README sync
 * skips them: an unpublished package has no installable API surface, so
 * generating a reference for it only adds pages a reader cannot use.
 */
function discoverPackages() {
  return discoverJavaScriptPackages(root)
    .map((pkg) => ({
      ...pkg,
      entries: resolvePackageTypeScriptExports(pkg.manifest),
    }))
    .filter((pkg) => pkg.entries.length > 0)
    .sort((a, b) => a.name.localeCompare(b.name));
}

function titleFromMarkdown(markdown, fallback) {
  const heading = markdown.match(/^#\s+(.+?)\s*$/m)?.[1]?.trim() || fallback;
  return heading
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/~~|[*_`]/g, "")
    .trim();
}

/**
 * Strip the `.md` suffix from relative TypeDoc cross-links so Starlight
 * resolves them (it serves extension-less routes). Databricks SDK references
 * rooted at `/api/workspace` or `/api/accounts` belong to docs.databricks.com,
 * so make their origin explicit before publishing them on this site. Other
 * external links (`http`, `mailto`, anchors, absolute paths) pass through
 * untouched. The remaining case/dot mismatch between the flat filenames and
 * Starlight's slugs is reconciled later by {@link slugifyApiFiles}.
 */
function normalizeTypedocLinks(markdown) {
  return markdown
    .replace(
      /(\]\()\/api\/(workspace|accounts)(\/[^)]*)(\))/g,
      "$1https://docs.databricks.com/api/$2$3$4",
    )
    .replace(
      /(\]\()([^)]+?)(\.md)(#[^)]+)?(\))/g,
      (match, open, target, _md, hash = "", close) => {
        if (/^(https?:|mailto:|#|\/)/.test(target)) return match;
        return `${open}${target}${hash}${close}`;
      },
    );
}

/**
 * The route slug Starlight derives from a content filename: lowercase and dots
 * removed. `--flattenOutputFiles` emits dotted, mixed-case names like
 * `Namespace.databricks.md` and `databricks.TypeAlias.ContextLike.md`, so their
 * served routes collapse to `namespacedatabricks` / `databrickstypealiascontextlike`.
 * We rename each page to a hyphenated form of that slug (readable, collision-free,
 * and unchanged by the slugifier) so the on-disk filename equals the served route.
 */
function apiSlug(basenameNoExt) {
  return basenameNoExt.toLowerCase().replace(/\./g, "-");
}

function markdownAnchors(markdown) {
  const anchors = new Set(
    [...markdown.matchAll(/\b(?:id|name)=["']([^"']+)["']/g)].map((match) => match[1]),
  );
  const counts = new Map();
  for (const match of markdown.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    const base = match[1]
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/<[^>]+>/g, "")
      .replace(/[`*_~]/g, "")
      .trim()
      .toLowerCase()
      .replace(/[^\p{Letter}\p{Number}\s_-]/gu, "")
      .replace(/\s+/g, "-");
    if (!base) continue;
    const count = counts.get(base) ?? 0;
    anchors.add(count === 0 ? base : `${base}-${count}`);
    counts.set(base, count + 1);
  }
  return anchors;
}

/**
 * Reconcile flat TypeDoc filenames with the routes Starlight actually serves,
 * and rewrite intra-package cross-links to absolute, always-resolvable routes.
 *
 * The normalization enforces two route constraints:
 *
 *   1. TypeDoc's mixed-case, dotted filenames (`Namespace.mcp.md`,
 *      `mcp.Interface.ResolvedMcp.md`) slugify to lowercase, dot-free routes.
 *      We rename each page (except `index.md`, the directory root) to
 *      `apiSlug(name)` so the on-disk filename equals the served route.
 *   2. Starlight serves EVERY page at a trailing-slash directory route
 *      (`/api/<pkg>/namespace-mcp/`), and raw relative markdown links are
 *      resolved by the browser against that URL. So a bare `mcp-interface-...`
 *      link from a namespace page resolved to a nested child
 *      (`/api/<pkg>/namespace-mcp/mcp-interface-...`) that doesn't exist - a
 *      404. We rewrite every intra-package link to an ABSOLUTE route
 *      (`<base>/api/<pkg>/<slug>`), which resolves identically from the index,
 *      a namespace page, or a symbol page.
 *
 * Verify-and-drop: a link whose target isn't a real page on disk (after
 * rename) is unwrapped to plain text rather than emitted as a 404. Runs last,
 * after empty pages are pruned and re-exports stripped, so the on-disk set is
 * final.
 */
function slugifyApiFiles(outDir) {
  const pkgSlug = path.basename(outDir);
  const files = walk(outDir).filter((p) => p.endsWith(".md"));
  // Map every original basename -> its final slug, and record the set of slugs
  // that actually exist on disk (index included) for the verify-and-drop pass.
  const rename = new Map();
  const slugs = new Set();
  const anchors = new Map();
  for (const file of files) {
    const original = path.basename(file, ".md");
    const slug = original === "index" ? "index" : apiSlug(original);
    slugs.add(slug);
    anchors.set(slug, markdownAnchors(read(file)));
    if (slug !== original) rename.set(original, slug);
  }
  const routeFor = (slug) =>
    slug === "index" ? `${base}/api/${pkgSlug}/` : `${base}/api/${pkgSlug}/${slug}`;
  // A target may arrive as the original dotted name (pre-rename) or already a
  // slug; normalize either to the final slug.
  const targetSlug = (target) =>
    rename.get(target) ?? (slugs.has(target) ? target : apiSlug(target));

  let droppedTotal = 0;
  for (const file of files) {
    const text = read(file);
    const next = text
      .replace(
        /(\[)([^\]]*)(\]\()(\.\/)?([^)#]+)(#[^)]*)?(\))/g,
        (match, lb, label, open, _dot = "", target, hash = "", close) => {
          // Leave external links, anchors, and already-absolute routes alone.
          if (/^(https?:|mailto:|#|\/)/.test(target)) return match;
          const slug = targetSlug(target);
          if (slugs.has(slug) && (!hash || anchors.get(slug)?.has(hash.slice(1)))) {
            return `${lb}${label}${open}${routeFor(slug)}${hash}${close}`;
          }
          // Verify-and-drop: no such page -> unwrap to plain text (keep the hash
          // off; it pointed at a route that doesn't exist).
          droppedTotal += 1;
          return label;
        },
      )
      .replace(/\[([^\]]+)\]\(#([^)]+)\)/g, (match, label, hash) => {
        const slug = path.basename(file, ".md");
        const current = rename.get(slug) ?? (slugs.has(slug) ? slug : apiSlug(slug));
        if (anchors.get(current)?.has(hash)) return match;
        droppedTotal += 1;
        return label;
      });
    if (next !== text) write(file, next);
  }
  if (droppedTotal > 0) {
    console.warn(`  ${pkgSlug}: dropped ${droppedTotal} link(s) with no target page`);
  }
  for (const [original, slug] of rename) {
    const from = path.join(outDir, `${original}.md`);
    const to = path.join(outDir, `${slug}.md`);
    if (fs.existsSync(from)) fs.renameSync(from, to);
  }
}

/**
 * Drop TypeDoc's `## References` section from a package `index.md`. It lists
 * the barrel's `export { … } from` re-exports as `Re-exports [X]` entries, each
 * just re-linking a symbol already documented under its namespace - noise that
 * adds nothing. Removes the heading through the next H2 (or end of file).
 */
function stripReExports(indexPath) {
  if (!fs.existsSync(indexPath)) return;
  const lines = read(indexPath).split("\n");
  const start = lines.findIndex((l) => l.trim() === "## References");
  if (start === -1) return;
  let end = lines.findIndex((l, i) => i > start && /^## /.test(l));
  if (end === -1) end = lines.length;
  lines.splice(start, end - start);
  write(
    indexPath,
    `${lines
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trimEnd()}\n`,
  );
}

function addFrontmatter(file, pkg) {
  const markdown = normalizeTypedocLinks(read(file));
  if (markdown.startsWith("---\n")) return;
  const title = titleFromMarkdown(markdown, pkg.name);
  const publishedEntries = pkg.entries.map((entry) => `\`${entry.importPath}\``).join(", ");
  const body = [
    path.basename(file) === "index.md" ? `Published entry points: ${publishedEntries}.` : undefined,
    stripLeadingH1(markdown),
  ]
    .filter(Boolean)
    .join("\n\n");
  write(
    file,
    [
      "---",
      `title: ${yamlString(title)}`,
      `description: ${yamlString(`Generated TypeScript API reference for ${pkg.name}.`)}`,
      `source: ${yamlString(posix(path.relative(root, pkg.manifest)))}`,
      "editUrl: false",
      "---",
      "",
      "<!--",
      "  Generated by docs/scripts/generate-api-docs.mjs.",
      "  Do not edit generated files under .docs-build/.",
      "-->",
      "",
      body,
    ].join("\n"),
  );
}

function buildApiIndex(packages) {
  const rows = packages
    .map((pkg) => {
      const link = `./${pkg.slug}/`;
      const summary = (fs.existsSync(pkg.readme) ? summaryText(read(pkg.readme)) : "").replace(
        /\|/g,
        "\\|",
      );
      return `| [${pkg.name}](${link}) | ${groupTitle(pkg.group)} | ${summary} |`;
    })
    .join("\n");
  return [
    "---",
    'title: "API reference"',
    'description: "Generated TypeScript and Python API reference for dbx-tools packages."',
    'source: "packages"',
    "editUrl: false",
    "---",
    "",
    "<!--",
    "  Generated by docs/scripts/generate-api-docs.mjs.",
    "  Do not edit generated files under .docs-build/.",
    "-->",
    "",
    "Generated from published TypeScript export maps and Python source ASTs and docstrings. For usage guides and rationale, start with the package README under Package Reference; edit the owning source documentation and rerun the docs generator to update these pages.",
    "",
    "| Package | Area | Summary |",
    "| --- | --- | --- |",
    rows,
    "",
  ].join("\n");
}

function enrichPackageGuide(pkg) {
  const apiDirectory = path.join(apiRoot, pkg.slug);
  const apiIndex = path.join(apiDirectory, "index.md");
  const packageGuide = path.join(docsRoot, "packages", `${pkg.slug}.md`);
  const guideRoute = withBase(`/packages/${pkg.slug}/`);

  if (fs.existsSync(apiIndex)) {
    write(apiIndex, addApiGuideLink(read(apiIndex), pkg.name, guideRoute));
  }
  if (fs.existsSync(packageGuide)) {
    const symbols = apiSymbolLinks(apiDirectory, pkg.slug, base);
    write(packageGuide, linkPackageGuideApi(read(packageGuide), symbols));
  }
}

/**
 * The prose body of a generated page, with frontmatter, the generated-file
 * HTML comment, headings, list items, and horizontal rules stripped. Empty
 * when the page carries no actual documentation - just navigation.
 */
function pageProse(markdown) {
  return markdown
    .replace(/^---\n[\s\S]*?\n---\n/, "") // frontmatter
    .replace(/<!--[\s\S]*?-->/g, "") // generated-file comment
    .split("\n")
    .filter((line) => {
      const t = line.trim();
      if (t === "" || t === "***") return false; // blank / rule
      if (t.startsWith("#")) return false; // heading
      if (/^[-*] /.test(t)) return false; // list item (link list)
      return true;
    })
    .join("\n")
    .trim();
}

/**
 * Drop `Namespace.*.md` pages that carry no prose - a bare list of the symbols
 * they re-export adds nothing the symbol pages and the package index don't
 * already give (per the "useful or omitted" rule). A namespace page gets real
 * content by adding a `@module` doc comment to its source file; until then it
 * is omitted. Links to the removed pages are stripped from the package
 * `index.md` so no dead nav entry is left behind.
 */
function pruneEmptyNamespacePages(outDir) {
  const removedSlugs = [];
  for (const file of walk(outDir).filter((p) => /\/Namespace\.[^/]+\.md$/.test(posix(p)))) {
    if (pageProse(read(file)) === "") {
      removedSlugs.push(path.basename(file, ".md"));
      fs.rmSync(file);
    }
  }
  if (removedSlugs.length === 0) return;
  const indexPath = path.join(outDir, "index.md");
  if (!fs.existsSync(indexPath)) return;
  const removed = new Set(removedSlugs);
  const index = read(indexPath)
    .split("\n")
    // Drop `- [name](Namespace.x)` links that point at a removed page.
    .filter((line) => {
      const m = line.match(/^[-*] \[[^\]]+\]\((Namespace\.[^)#]+)/);
      return !(m && removed.has(m[1]));
    })
    .join("\n")
    // Collapse a now-empty `## Namespaces` heading (no links under it).
    .replace(/^## Namespaces\n(?=\n*(##|$))/m, "");
  write(indexPath, index);
}

function schemaPagePath(outDir, exportName) {
  const files = walk(outDir).filter((p) => p.endsWith(".md"));
  const suffixes = [];
  if (exportName.endsWith("Schema")) {
    suffixes.push(
      `.TypeAlias.${exportName.slice(0, -"Schema".length)}.md`,
      `.Variable.${exportName}.md`,
    );
  } else {
    suffixes.push(`.TypeAlias.${exportName}.md`, `.Variable.${exportName}.md`);
  }
  return files.filter((file) => suffixes.some((suffix) => path.basename(file).endsWith(suffix)));
}

async function injectZodSchemaDocs(pkg, outDir) {
  for (const entry of pkg.entries) {
    let module;
    try {
      module = await import(pathToFileURL(entry.file).href);
    } catch {
      continue;
    }
    for (const [name, value] of Object.entries(module)) {
      let section;
      try {
        section = schemaDocsMarkdown(value, name);
      } catch (error) {
        throw new Error(
          `Failed to render Zod schema docs for ${pkg.name} ${entry.subpath} export ${name}`,
          { cause: error },
        );
      }
      if (!section) continue;
      for (const file of schemaPagePath(outDir, name)) {
        write(file, injectSchemaSection(read(file), section));
      }
    }
  }
}

async function generatePackageApi(pkg, typedocBin) {
  const outDir = path.join(apiRoot, pkg.slug);
  fs.rmSync(outDir, { recursive: true, force: true });

  await checkedSpawn(
    DOCS_NODE,
    [
      typedocBin,
      ...sequence(pkg.entries.map((entry) => entry.file))
        .distinct()
        .map((entry) => posix(path.relative(siteRoot, entry)))
        .toArray(),
      "--plugin",
      "typedoc-plugin-markdown",
      "--tsconfig",
      posix(path.relative(siteRoot, pkg.tsconfig)),
      "--entryPointStrategy",
      "resolve",
      "--name",
      pkg.name,
      "--out",
      posix(path.relative(siteRoot, outDir)),
      "--entryFileName",
      "index.md",
      // Flat, same-directory filenames. Without this TypeDoc nests output
      // under a literal `@dbx-tools/` folder, which corrupts every cross-link
      // and breaks case-sensitive filenames on the Linux CI runner.
      "--flattenOutputFiles",
      "true",
      "--readme",
      "none",
      "--hidePageHeader",
      "--hideBreadcrumbs",
      "--disableSources",
      "--skipErrorChecking",
      "--cleanOutputDir",
      "true",
    ],
    `TypeDoc generation for ${pkg.name}`,
    {
      cwd: siteRoot,
    },
  );

  const mdFiles = walk(outDir).filter((p) => p.endsWith(".md"));
  for (const file of mdFiles) {
    addFrontmatter(file, pkg);
  }

  await injectZodSchemaDocs(pkg, outDir);

  pruneEmptyNamespacePages(outDir);

  // A package with real API surface emits per-symbol pages. Keep the package
  // landing even when it has no declarations so every published package README
  // can link to a stable API route that still records its public import paths.
  const hasSymbols = mdFiles.some((p) =>
    /(?:^|\.)(Function|Interface|TypeAlias|Enumeration|Variable|Class)\./.test(path.basename(p)),
  );
  if (!hasSymbols) {
    console.warn(`  ${pkg.name}: no public TypeScript declarations`);
  }

  // Drop the re-export noise, then rename files + rewrite links so the on-disk
  // names match the routes Starlight serves (must be last - it moves files).
  stripReExports(path.join(outDir, "index.md"));
  slugifyApiFiles(outDir);
  return true;
}

async function checkedSpawn(command, args, description, options = {}) {
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: root,
      stdio: ["ignore", "pipe", "pipe"],
      ...options,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      reject(new Error(`${description} failed\n${error.message}`));
    });
    child.on("close", (status) => {
      const output = `${stdout}\n${stderr}`.trim();
      if (status !== 0) {
        reject(new Error(`${description} failed${output ? `\n${output}` : ""}`));
        return;
      }
      if (stdout.trim()) process.stdout.write(`${stdout.trim()}\n`);
      resolve();
    });
  });
}

async function generatePythonPackageApi(pkg) {
  const output = path.join(apiRoot, pkg.slug, "index.md");
  // The uv workspace resolves the supported Python runtime and dependencies.
  await checkedSpawn(
    "uv",
    [
      "run",
      "python",
      path.join(root, "docs", "scripts", "generate_python_api.py"),
      "--package",
      pkg.dir,
      "--output",
      output,
      "--repo-root",
      root,
    ],
    `Python API generation for ${pkg.name}`,
  );
  return fs.existsSync(output);
}

async function main() {
  if (!fs.existsSync(siteRoot)) {
    throw new Error("Missing .docs-build/site. Run docs/scripts/sync-readmes.mjs first.");
  }

  const typescriptPackages = discoverPackages();
  const pythonPackages = discoverPythonPackages(root);
  const typedocBin = packageBinary("typedoc", "typedoc");
  const typedocWorkers = Number(
    process.env.DOCS_TYPEDOC_WORKERS ?? Math.min(4, availableParallelism()),
  );
  if (!Number.isSafeInteger(typedocWorkers) || typedocWorkers < 1) {
    throw new Error(`DOCS_TYPEDOC_WORKERS must be a positive integer, got ${typedocWorkers}`);
  }
  fs.rmSync(apiRoot, { recursive: true, force: true });
  fs.mkdirSync(apiRoot, { recursive: true });

  const [typescriptGenerated, pythonGenerated] = await Promise.all([
    mapConcurrent(
      typescriptPackages,
      async (pkg) => ((await generatePackageApi(pkg, typedocBin)) ? pkg : undefined),
      { concurrency: typedocWorkers },
    ),
    mapConcurrent(
      pythonPackages,
      async (pkg) => ((await generatePythonPackageApi(pkg)) ? pkg : undefined),
      { concurrency: 5 },
    ),
  ]);
  const generated = [...typescriptGenerated.filter(Boolean), ...pythonGenerated.filter(Boolean)];

  for (const pkg of generated) enrichPackageGuide(pkg);

  write(
    path.join(apiRoot, "index.md"),
    buildApiIndex(
      generated.sort(
        (left, right) =>
          left.group.localeCompare(right.group) || left.name.localeCompare(right.name),
      ),
    ),
  );
  console.log(
    `Generated API docs for ${generated.length} packages into ${posix(path.relative(root, apiRoot))}`,
  );
}

await main();
