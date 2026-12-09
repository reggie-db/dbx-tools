# Native authoring contract fixture

`native-mcp-tools.json.gz` is a deterministic gzip of an unmodified subset of
`packages/agent/generated/mcp-tools.json` from dbx-slides
`v2026.12.8-dbx.16` (`fc7a1471af3f5123af2ebf2f4be778454461a768`).
The complete source artifact has SHA-256
`5651f25095b3cae841d155ab1be0766affa4b42beb6837dbc57943af4c433cd2`.

The subset contains inputs for `deck_list`, `deck_list_templates`,
`deck_get_info`, `deck_get_slide`, `deck_update_slide`, `deck_validate`,
`deck_lint`, their transitively
referenced `$defs`, and the generated resource addresses. `deck_list_templates` output is also retained to validate
compatible and unavailable catalog fixtures. It is test data, not a
runtime tool registry or a second schema owner. Zod's native `fromJSONSchema`
validates examples against those inputs; no local slide or mutation validator
is defined.

To refresh, verify a released owner's artifact digest, extract those complete
input schemas, recursively include each referenced `$defs` entry, retain the
resource addresses and source identity, serialize with sorted keys and compact
JSON, and gzip with `mtime=0`. Do not manually modify native schemas. Run the
published MCP/Code Mode tests after updating the fixture.
