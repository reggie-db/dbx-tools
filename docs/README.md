# dbx-tools documentation

Use this directory for product guides, release history, and the documentation-site
generator.

## Start with a task guide

- [Use the dbx CLI and local services](cli-and-local-services.md)
- [Connect model clients to Databricks](model-gateway.md)
- [Host Mastra agents with AppKit](appkit-mastra.md)
- [Configure AppKit backends](appkit-backend.md)
- [Use shared cross-runtime utilities](shared-core.md)
- [Add approval-gated email](email.md)
- [Work with data and files](data-and-files.md)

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
