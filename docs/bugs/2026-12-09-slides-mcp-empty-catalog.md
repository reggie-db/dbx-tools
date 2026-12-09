# Slides MCP startup failure produced a tool-free answer

Status: fixed locally; deployed verification is pending a user-held release and deployment.

## Evidence

- Deployed trace `tr-c48fe3be3b0fc3f515e2b3e5b10a54cd` failed in
  `mastra.agent.resolve_tools` with `Slides service unavailable`.
- The native durable runtime caught that tool-resolution failure and continued
  into the model with no tools. The resulting answer did not establish that
  slides lacked those operations.
- Read-only database inspection found that the app service principal could
  neither create in `public` nor access the local owner's
  `public.turboslide_blobs`. Slides initialized that table before listening.
  Child stderr was unavailable, so the exact deployed database exception was
  not observed.

## Local changes

- A native Mastra input processor resolves required MCP readiness before model
  execution, so durable turns fail rather than silently losing their catalog.
  Failed readiness and discovery remain retryable.
- AppKit's service-agnostic schema helper prepares dedicated storage from its
  existing storage writer roles, transactionally, before the slides consumer is
  authorized. Route registration precedes listening; schema preparation, token
  authorization, sidecar launch, and MCP readiness remain lazy.
- dbx-slides uses a stable dedicated schema and accepts the native
  `--postgres-schema` option. Existing owner data imports once without replacing
  destination data. No principal-specific schema or `public` fallback is used.

## Verification boundary

Regression coverage includes native durable failures and recovery, warm catalog
reuse, broker preparation ordering, restricted PostgreSQL roles, cross-role
tables and sequences, failed grants, and one-time import.

A real managed dbx-slides child against an isolated PostgreSQL database exposed
96 native tools. Both owner and service-principal launches discovered the tools,
executed `deck_list`, reused their warm catalog, and accessed shared storage.
No production grants, release, or deployment were changed for this verification.

The change spans dbx-slides and dbx-tools. When the release hold is lifted,
publish the dbx-slides server with `--postgres-schema` support before shipping
the corresponding managed plugin. The plugin does not fall back to an older
server lacking that storage contract.
