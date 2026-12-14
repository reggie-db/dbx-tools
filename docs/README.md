# dbx-tools documentation

Use this directory for product guides, release history, and the documentation-site
generator.

## Start with a task guide

- [Build an AppKit application](get-started-appkit.md)
- [Build agents and Genie experiences](agents-and-genie.md)
- [Host Mastra agents with AppKit](appkit-mastra.md)
- [Configure AppKit backends](appkit-backend.md)
- [Connect model clients to Databricks](model-gateway.md)
- [Add memory, search, and approved actions](memory-search-and-actions.md)
- [Work with Databricks files and ingestion](data-and-files.md)
- [Add approval-gated email](email.md)
- [Run per-user Lakebox workloads](lakebox.md)
- [Use the dbx CLI and local services](cli-and-local-services.md)
- [Use shared cross-runtime utilities](shared-core.md)

The published site orders guides by reader benefit. `GUIDE_ORDER` in
`docs/scripts/site-config.mjs` is the single source of that order, and this list
and the root README must match it.

Package READMEs provide the shortest runnable path. The generated API pages
provide declaration-level reference. Contributor and release procedures live
in [the Projen guide](../projen/README.md).

## Track engineering work

Use Backlog.md from the repository root.

```bash
backlog instructions overview
backlog task list --exclude-status Done --plain
backlog search "query" --plain
backlog browser
```

[Project configuration](../backlog.config.yml) defines the workflow.
[Supporting documents](../backlog/docs) contain specifications and research
evidence. [Archived records](../backlog/archive) preserve historical work.
Tasks own acceptance criteria, progress, and verification.
[Contributor setup](../README.md#track-repository-work)
and [agent instructions](../AGENTS.md) describe how to use them.

[Release notes](releases) remain alongside the product documentation.

## Build the site

The site is generated from the root README, package READMEs, and direct
`docs/*.md` guides. Run `bun run docs:link-check` for a fast Markdown link
check. Full site build, preview, API generation, and DNS procedures are in
[the Projen guide](../projen/README.md#build-and-publish-the-documentation-site).
