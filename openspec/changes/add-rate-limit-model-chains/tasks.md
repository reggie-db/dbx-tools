# Tasks

## 1. Schema-owned chain configuration

- [x] 1.1 Add the repeated `rateLimitFallbackModel` declaration and `events` opt-in to the shared runtime/CLI schemas, with one parsed chain contract and validation for malformed/duplicate names and members; verify shared option tests cover CLI and programmatic input, defaults, and invalid forms.
- [x] 1.2 Pass chain declarations and event mode through foreground startup and current-user service serialization without persisting credentials; verify CLI tests cover repeated flags, service install/reparse, and disabled-by-default event mode.
- [x] 1.3 Generate CLI help from the owning schema with `bun run docs:cli`, document two named chains and `--events` in the package README, and verify documented flags and `bun run docs:link-check`.

## 2. Reusable rate-limit recovery

- [x] 2.1 Extend the existing profile-fallback owner with non-waiting attempt/exhaustion results, one-profile support for chains, identity-safe cooldown keys, earliest recovery timing, and half-open admission while preserving ordinary concrete-model behavior; verify focused profile-fallback tests with injected time, controlled concurrent promises, and aborted signals.
- [x] 2.2 Cover header/body/default cooldown precedence, duplicate profiles in one workspace, stale-entry pruning, translated fetch reauthentication, canceled 429 bodies, and immediate chain exhaustion without guessed delays in the profile-fallback test suite; verify the focused suite passes.

## 3. Virtual model resolution and forwarding

- [x] 3.1 Resolve chain members against one accessible catalogue snapshot using existing exact/fuzzy selection and reject unavailable, ambiguous, duplicate, non-chat, or colliding matches; verify registry/gateway tests cover resolution errors, catalog refresh, and principal separation.
- [x] 3.2 Add exact virtual-model selection, conservative OpenAI/Codex discovery, and chain-only response metadata without changing built-in virtual models or concrete routing; verify model-list/gateway tests cover namespaced IDs, capability and limit bounds, embeddings rejection, and ordinary model parity.
- [x] 3.3 Forward each compatible member with the original request intent, per-target route/temperature/reasoning adaptation, profile-first traversal, same-model 400 retry, and 429-only model movement; verify deterministic gateway tests cover direct and translated streaming paths, `xhigh` to `high`, feature skipping, non-429 termination, cancellation, and no mid-stream replay.
- [x] 3.4 Document route order, effort mapping, cooldown recovery, and exhaustion in the model-gateway README; verify runnable examples match generated CLI help and `bun run docs:link-check`.

## 4. Optional event feed and subscriber lifecycle

- [x] 4.1 Define strict versioned wire event schemas and safe model-label policy in `@dbx-tools/shared-model-gateway`; verify schema tests accept expected request/attempt/cooldown/chain/snapshot/gap variants and reject content, credential, identity, and arbitrary fields.
- [x] 4.2 Publish logical-request and upstream-attempt events from the gateway with process-local counters, generated correlation/sequence IDs, terminal stream outcomes, optional observed usage, and an in-process subscribe/unsubscribe API; verify deterministic tests cover one request with multiple attempts, status counters, custom-model pseudonyms, missing usage, listener failure, and disabled mode.
- [x] 4.3 Expose the shared SSE route only when enabled in standalone and AppKit plugin modes, reusing AppKit stream helpers and the gateway's access policy; verify route tests cover authorization before snapshot, named JSON events, bounded slow-subscriber behavior, disconnect/shutdown cleanup, and restart-local counters without disk writes.
- [x] 4.4 Keep 429/upstream error warnings and concise chain-movement logs while avoiding routine per-attempt disk logs; document subscriber usage, privacy fields, backpressure gaps, and instance-local/non-replay semantics in the model-gateway README and verify `bun run docs:link-check`.

## 5. Cross-boundary verification

- [x] 5.1 Run affected package tests and TypeScript source/test compiles for shared-model-gateway, model, appkit-model-gateway, CLI, and AppKit route boundaries; verify no unrelated failures are changed or mislabeled.
- [x] 5.2 Run generated-artifact freshness, generated CLI reference checks, `bun run format:check`, and targeted lint for changed files; inspect the final diff to confirm it contains only this change and preserves the seeded unrelated worktree files untouched.

## 6. Programmatic fallback rules

- [x] 6.1 Add Zod-owned programmatic traversal and scoped cooldown rules without adding CLI flags; verify defaults preserve current behavior and invalid bounds are rejected.
- [x] 6.2 Apply global, profile, resolved-model/member-query, and last-matching exact-target cooldown precedence with upstream-hint selection and final safety bounds; verify focused deterministic tests.
- [x] 6.3 Apply profile fallback, model fallback, and cooling-wait controls while preserving 429-only attempted-target movement, cancellation, compatibility retry, and no mid-stream replay; verify focused gateway/profile-fallback tests.
- [x] 6.4 Document the exact API, defaults, precedence, and a two-profile GPT 6.1 Sol to GPT 6 Sol to GPT 5.6 Sol example; run focused package, compile, generated, format, and link validation.

## Workflow follow-up

- After review and application, verify the implemented change against these specs before archiving it.
