# dbx-tools documentation

Use this directory for task guides, active engineering plans, resolved work,
and the documentation-site generator.

## Start with a task guide

- [Use the dbx CLI and local services](cli-and-local-services.md)
- [Connect model clients to Databricks](model-gateway.md)
- [Use AppKit and Mastra](appkit-mastra.md)
- [Use AppKit backend utilities](appkit-backend.md)
- [Use shared core utilities](shared-core.md)
- [Send approval-gated email](email.md)
- [Work with data and files](data-and-files.md)

Package READMEs provide the shortest runnable path. The generated API pages
provide declaration-level reference. Contributor and release procedures live
in [the Projen guide](../projen/README.md).

## Track engineering work

- [Active enhancements](enhancements/README.md)
- [Active bugs](bugs/README.md)
- [Archived work](archived/README.md)
- [Release notes](releases/README.md)

## Build the site

The site is generated from the root README, package READMEs, and direct
`docs/*.md` guides. Run `bun run docs:link-check` for a fast Markdown link
check. Full site build, preview, API generation, and DNS procedures are in
[the Projen guide](../projen/README.md#build-and-publish-the-documentation-site).
