/**
 * Published task-guide order for the documentation site nav, the `llms`
 * indexes, and the entry lists in the root and docs READMEs.
 *
 * Order by how much a reader gains from the guide, not by package name: start
 * with the application entry point, then the flagship agent surface and the
 * hosting and configuration detail it needs, then capability add-ons, then
 * narrower operational guides, then low-level shared utilities. Keep every
 * `docs/*.md` guide listed once; an unlisted guide sorts after these by title.
 */
export const GUIDE_ORDER = [
  "get-started-appkit",
  "agents-and-genie",
  "appkit-mastra",
  "appkit-backend",
  "model-gateway",
  "memory-search-and-actions",
  "data-and-files",
  "email",
  "lakebox",
  "cli-and-local-services",
  "shared-core",
];

/** Resolve the canonical docs URL and route base for local and Pages builds. */
export function docsSiteConfig(env = process.env) {
  const site = env.DOCS_SITE_URL?.trim() || "https://reggie-db.github.io";
  const configuredBase = env.DOCS_BASE;
  const rawBase =
    configuredBase !== undefined
      ? configuredBase
      : env.GITHUB_REPOSITORY?.endsWith("/dbx-tools")
        ? "/dbx-tools"
        : "";
  const normalized = rawBase.trim().replace(/^\/+|\/+$/g, "");
  return {
    site: site.replace(/\/+$/g, ""),
    base: normalized ? `/${normalized}` : "",
  };
}
