# Documentation and work tracking

- Keep the root `README.md` focused on Databricks developer value.
- Write package READMEs for users: outcomes, runnable workflows, configuration, and operational limits. Keep development policies and implementation-history explanations out of product guides.
- Generate CLI command and option references from the owning parser's help or documentation API, including subcommands and forwarded options. Render each command as markdown tables for arguments, options, and child commands that command owns. Do not treat parent flags as global or repeat them on subcommands that do not declare them. Exclude built-in help commands and flags; do not maintain parallel option tables or hand-edit generated README sections.
- CLI option names, defaults, choices, environment variables, and routine behavior belong in the owning schema descriptions. After changing them, run `bun run docs:cli` and commit the generated reference. Handwritten README prose may mention a flag only in a runnable workflow or when explaining a non-obvious interaction or operational constraint. Never enumerate or restate routine options beside generated help.
- Put detailed workspace/generator guidance in `projen/README.md`.
- Keep website product guides directly under `docs/`; package-specific guidance remains in package READMEs. Preserve their published guide routes.
- Track implementation, bugs, plans, research, and audits through Backlog.md in `backlog/`, configured by `backlog.config.yml`. Search existing records before creating work and use the native CLI for record changes.
- Use the configured task types for work categories and labels for cross-cutting concerns. Keep acceptance criteria, implementation plans, progress, verification evidence, and final summaries on the task. Preserve dependencies and link supporting documents through task documentation references.
- Use Backlog for deferred work, Ready for scoped work awaiting execution, In Progress for active implementation, Blocked for an identified dependency, In Review for pending review or acceptance, Verified for recorded validation awaiting closeout, and Done for completed work. Record the evidence supporting each transition. Required user acceptance remains pending until the user confirms it.
- Keep current specifications, research evidence, and active supporting material in `backlog/docs/`. Keep historical source material in `backlog/archive/docs/`. Link decision records created through `backlog decision` to their tasks. Preserve historical outcomes and outstanding validation when importing or reconciling work.
- Keep open tasks focused on outcomes and a short acceptance checklist. Use supporting documents for detailed context. Mark completed work Done when recorded evidence supports completion.
- Archive completed tasks during cleanup. Archive canceled, duplicate, or superseded work with its disposition recorded. Restore an archived task through the CLI before updating it.
- Keep documentation-site tooling under `docs/scripts/`, configuration under `docs/`, and repository-authored consumer skills under `docs/agent-skills/`. Install personal Backlog skills globally.
- Keep generated release notes under `docs/releases`; do not mix release history with plans or research.
- Do not mention predecessor repositories or migrations in public docs.
- When changing future-agent behavior, update the root `AGENTS.md` and affected scoped instructions first.

## Site generation

- Documentation is generated from root/package READMEs and `docs/*.md` guides by `docs/scripts/sync-readmes.mjs`, with API pages from `docs/scripts/generate-api-docs.mjs`. Install the generated site with `bun install`. Run TypeDoc and Astro with Node (`docs/scripts/docs-toolchain.mjs` `DOCS_NODE`); do not use npm.
