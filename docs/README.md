# dbx-tools documentation

Use this directory for product guides, current engineering work, backlog,
research, release history, and the documentation-site generator.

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

- [Active enhancements](enhancements/README.md)
- [Enhancement backlog](backlog/enhancements/README.md)
- [Active bugs](bugs/README.md)
- [Research](research/README.md)
- [Archived work](archived/README.md)
- [Release notes](releases/)

Keep direct `docs/*.md` files focused on current user and contributor guides.
Working plans belong in `enhancements/`, deferred plans in
`backlog/enhancements/`, open defects in `bugs/`, and closed work in
`archived/`. Group research by topic under `research/`; completed research
remains there with its status recorded in the topic index.

## Build the site

The site is generated from the root README, package READMEs, and direct
`docs/*.md` guides. Run `bun run docs:link-check` for a fast Markdown link
check. Full site build, preview, API generation, and DNS procedures are in
[the Projen guide](../projen/README.md#build-and-publish-the-documentation-site).
