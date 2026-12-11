---
id: doc-143
title: 2026-12-04-add-auth-proxy - tasks
type: other
created_date: '2026-12-11T22:44:47Z'
updated_date: '2026-12-11T22:58:39Z'
---
> Imported supporting material for [TASK-9](../../../../tasks/task-9%20-%202026-12-04-add-auth-proxy.md). The task owns current progress and acceptance. Apply the repository's current Backlog.md workflow when executing this material. Original dates, evidence, and historical outcomes follow.

# Tasks

## 1. Shared Databricks URL parser

- [x] 1.1 Add `packages/js/shared/core/src/databricks-address.ts` exporting `DatabricksAddressSchema` (a Zod discriminated union on `kind` with `origin`, `cloud` from the existing `CloudProvider`, `tier`, `workspaceId?`, `appName?`, `shard?`), `parseDatabricksAddress(input: UrlLike)`, `isDatabricksAppAddress(input)`, and a per-cloud workspace domain export (`databricksDomain(cloud)`). It reuses `urlBuilder` from `net.ts`. Verify with a table-driven `bun test` covering every host-classification scenario in `specs/databricks-address` and every example in the design table, including hyphenated app names, the Azure shard, staging and dev tiers, the `/apps/<name>` console path, plain-HTTP rejection, and look-alikes such as `evil-databricksapps.com` and `databricksapps.com.example.org`.
- [x] 1.2 Add `WorkspaceObjectKindSchema`, `WorkspaceObjectSchema`, and `workspaceObjectUrl(target, object)` to the same module, backed by one path table that `parseDatabricksAddress` also reads in reverse to fill `address.object` and the `?o=` workspace id. Verify with tests for every scenario in the workspace-object-link requirement, including a round trip over every identifier-specific kind, encoding, an unknown kind, and `?o=` only when known.
- [x] 1.3 Replace the `/ml/experiments/` literals in `appkit-mastra` `src/mlflow.ts` (`mlflowExperimentViewerUrl`, `resolveMlflowExperimentManagerUrl`) with `workspaceObjectUrl`. Verify that the existing appkit-mastra MLflow tests pass unchanged and that `rg '/ml/experiments/' packages/js --type ts -g '!**/test/**'` matches only shared-core.
- [x] 1.4 Switch `@dbx-tools/auth` `inferTarget` (`src/_profile-config.ts`) to `parseDatabricksAddress(...).kind === "account"`. Verify with new auth tests showing that Azure and GCP account hosts with an account id infer account, and that existing target tests pass.
- [x] 1.5 Switch `@dbx-tools/auth-gate` `hasTrustedRequestOrigin` (`src/auth.ts`) to `isDatabricksAppAddress`. Verify with auth-gate tests that accept AWS, Azure, and GCP app origins and reject a look-alike domain and an HTTP origin.
- [x] 1.6 Replace the `WORKSPACE_ID_REGEX` (`/\d{10,20}/`) host fallback in `@dbx-tools/databricks` `getWorkspaceId` (`src/workspace-client.ts`) with `parseDatabricksAddress(host)?.workspaceId` and delete the regex. Verify with tests showing that Azure, GCP, and app hosts return their id, and that an AWS `dbc-` host and a private-link name containing a long digit run return `undefined`.
- [x] 1.7 In `@dbx-tools/databricks-zerobus` (`src/zerobus.ts`), take the cloud provider from `parseDatabricksAddress` when the host classifies, and keep `resolveCloudLocation` only for the region (and for the provider when the host does not classify). Get the domain from the shared module's per-cloud workspace domain export instead of the local ternary. Verify with zerobus tests for Azure and AWS hosts producing the same endpoints as today. Record in the change notes whether GCP Zerobus needs `gcp.databricks.com`: the current code maps GCP to `cloud.databricks.com`, and that behavior is kept unchanged pending confirmation.
- [x] 1.8 Confirm a single owner by running `rg -n 'databricksapps\.com|accounts\.cloud\.databricks\.com' packages/js --type ts -g '!**/test/**'` and checking that matches remain only in shared-core and in documentation examples. Also confirm that `rg WORKSPACE_ID_REGEX packages` finds nothing. Record in the change notes that the Lakebox service-direct suffix and the Zerobus DNS-based region lookup were left in place on purpose (see design section 2).

## 2. Header policy in the existing fetch owner

- [x] 2.1 Add `headerPolicy: "replace" | "preserve"` (default `replace`) and `strip?: readonly string[]` to `fetchWorkspace` in `packages/js/node/databricks/src/fetch/workspace.ts`. Under `preserve`, keep caller `authorization`, add the workspace-id header only when it is absent, and skip the 401 retry when the caller supplied the token. Verify with new cases in the package's `bun test` for each policy, the strip list, and the no-retry rule.
- [x] 2.2 Audit every in-repo `fetchWorkspace` caller with `rg fetchWorkspace packages` and confirm that none changes behavior. Verify with `bun run --filter '@dbx-tools/databricks' test` and the model-gateway tests passing unchanged.

## 3. Package scaffolding

- [x] 3.1 Register `@dbx-tools/auth-proxy` in `projenrc/packages/node.ts`, next to `tunnel`, with dependencies on `@dbx-tools/auth`, `@dbx-tools/databricks`, `@dbx-tools/shared-core`, `http-proxy-3`, and `zod` (all `workspace:*` or catalog). Then run `bunx projen` once. Verify that `packages/js/node/auth-proxy/package.json` and the generated tsconfig exist and that `bun run bun-lockfile -- --check` passes.

## 4. Upstream overrides and profile matching

- [x] 4.1 Implement `src/upstream.ts` in auth-proxy as `classifyUpstream(url, hosts)`, layering configured `hosts[]` overrides and the `external` kind over shared-core `parseDatabricksAddress`, with no host patterns of its own. Verify with tests showing overrides take precedence (private-link alias, custom app domain) and that `rg databricksapps packages/js/node/auth-proxy/src` finds no suffix literals.
- [x] 4.2 Implement `src/profile-match.ts` on top of `@dbx-tools/auth` `listProfiles()`, applying the order static, rule, exact origin, then workspace id, with typed ambiguity and unmatched errors that name the candidates and contain no secrets. Verify with tests that use a fixture `.databrickscfg` passed through `configFile`, covering the ambiguous, unknown, and static-wins scenarios.

## 5. Decision core and credential pool

- [x] 5.1 Implement `AuthProxyConfigSchema` in `src/config.ts`. It includes `listen`, `profile`, `upstream`, `routes` (with per-route `verifyPath` and extra `headers`), `dynamic`, `hosts`, `verify`, `login`, the `identity` strip preset, and a `.describe()` on every field. Verify with schema tests for the AITR-shaped example config and for invalid configs (a route with no upstream or fallback, and a non-loopback bind without a bearer token), checking that the reported issue paths are correct.
- [x] 5.2 Implement a per-profile `AuthClient` pool with a single-flight `createAuthClient` per profile, using the configured `login` behavior. Verify with a test where 50 concurrent requests against a stub provider produce exactly one acquisition.
- [x] 5.3 Implement `decide(request, config)` covering ordered rules, the fallback (no credentials), dynamic subdomain (`<host>.localhost`) and path-host routing, the allowlist check, `stripPrefix`, and policy and strip resolution. Verify with tests for each routing-mode scenario in `specs/auth-proxy`, including rejection of `attacker.example.com.localhost`, path-host forwarding of a serving-endpoint base URL and an app path with its query string, a non-host first segment (`/static/app.js`, `/example.com/x`) getting a 404 or the fallback with no credential minted, and the CLI default enabling path-host only when no static upstream or routes are configured.

## 6. Library surfaces

- [x] 6.1 Implement `createAuthFetch(config)` on `decide` and `fetchWorkspace`. Follow redirects manually and drop injected credentials when a redirect crosses origins. Verify with tests against a local `Bun.serve` stub upstream for preserve, replace, 401 refresh, cross-origin redirect stripping, and rejected targets.
- [x] 6.2 Implement `createAuthProxyHandler(config)` with streamed request and response bodies, upstream abort on client disconnect, and the non-replayable streamed-body rule. Verify with stub-upstream tests for SSE chunk timing order, abort propagation, and a streamed upload receiving a 401 with no retry.
- [x] 6.3 Implement `startAuthProxyServer(config)` on `node:http` and `http-proxy-3` for `web` and `upgrade`, with `changeOrigin` and `autoRewrite`, and with headers minted from the pool. Verify with tests for an HTTP route, a WebSocket echo through a credentialed route (checking that the upstream saw `authorization`), and the fallback route receiving no credentials.
- [x] 6.4 Implement the shared path-host response rewrite: a same-origin `Location` becomes `/<host>/...`, another recognized Databricks host becomes `/<thatHost>/...`, and a foreign `Location` is left unchanged. Cookies pass through untouched. Wire it into the handler surface and the server's `proxyRes` event. Verify with tests for each scenario in the spec requirement that path-host redirects stay under the prefix, against a stub upstream that issues redirects.
- [x] 6.5 Add a parity test that sends the same request through all three surfaces and asserts the same upstream URL and the same injected header names.

## 7. Listener security and verification

- [x] 7.1 Move the bearer check out of `cli/dbx-tools/src/model-gateway/server.ts` (`gatewayBearerMiddleware`) into auth-proxy as `verifyListenerBearer` (loopback allowance, SHA-256 digest comparison, token stripped before forwarding). Update the model gateway to import it. Verify with the existing model-gateway bearer tests passing, new auth-proxy tests covering a public bind without a token and the bearer not being forwarded, and `rg gatewayBearerMiddleware` showing no duplicate implementation.
- [x] 7.2 Implement startup verification by kind: SCIM `Me` for workspace and account upstreams, and `verifyPath` or `GET /` with manual redirect for apps. Report the identity, and on failure name the upstream, the profile, and the status, with an OAuth hint for app 401s. Verify with stub tests for success, a workspace 403, and an app 401.
- [x] 7.3 Add a log-redaction test that runs requests at debug level and asserts that no token value appears in the captured log output.

## 8. Package docs

- [x] 8.1 Write `packages/js/node/auth-proxy/README.md` covering library fetch usage, embedding the handler in `Bun.serve`, a static app upstream, a local UI with a live backend route config, and dynamic host routing. It also documents the security model (loopback, allowlist, `preserve` versus `replace` for untrusted callers) and the operational limits (no HTTPS CONNECT, no HTTP/2 or HTTP/3 listener, streamed-body retry). Verify with `bun run docs:link-check` and `docs:check-source` passing.

## 9. CLI command

- [x] 9.1 Add `packages/js/cli/dbx-tools/src/auth-proxy/options.ts` (`AuthProxyCliOptionsSchema` projecting onto `AuthProxyConfigSchema`, `--config <file>`, flags overriding file values) and `cli.ts` (`buildProgram` that starts the server, prints the listen URL plus each static route with its profile and identity, and handles SIGINT and SIGTERM shutdown). Register it with `addForwardedCommand(program, "auth-proxy", ...)` in `src/cli.ts`. Verify with `packages/js/cli/dbx-tools/test/auth-proxy-cli.test.ts` covering the flag-only static upstream, the invalid config file exit code and path, and flag override.
- [x] 9.2 Add `cli-service` install and tray wiring that mirrors the model-gateway command, with `login` defaulting to false in service mode. Verify with a CLI test that service mode resolves `login: false` and that `dbx auth-proxy --help` lists the service subcommands.
- [x] 9.3 Run `bun run docs:cli` and commit the generated `dbx auth-proxy` reference. Verify with the generated-artifact freshness lane in `bun run test`.

## 10. Model gateway adoption

- [x] 10.1 Replace the URL rebasing and authentication in `ProfileFallback.createFetch` (`packages/js/node/appkit-model-gateway/src/profile-fallback.ts`) with one cached `createAuthFetch` per profile, keeping ordering, cooldowns, and 429 semantics in the gateway. Verify that the existing profile-fallback tests pass unchanged and that a new test shows each attempt reaching the correct workspace origin with that profile's credential.
- [x] 10.2 Decide whether `transport.ts` `fetchDatabricks` should route through the per-profile auth fetch, and record the decision. Verified: it stays on `fetchWorkspace`, because it authenticates with the per-request AppKit execution-context client and `fetchWorkspace` already owns minting, the header policy, and the refresh; see the implementation notes.
- [x] 10.3 Add `@dbx-tools/auth-proxy` to the model-gateway package's Projen dependencies, run `bunx projen`, and verify with `bun run version:check` and `bun run bun-lockfile -- --check`.

## 11. Integration

- [x] 11.1 Run `bun run build` and `bun run test` and confirm all lanes pass, or report unrelated failures separately.
- [x] 11.2 Run a manual smoke test with a user-selected profile: `dbx auth-proxy --profile <name> --upstream <app-url> --verify` followed by `curl http://127.0.0.1:<port>/`, and record the verified identity and response status in the change notes.

## Implementation notes

- Module layout differs from the task wording: profile matching lives in `src/upstream.ts` with classification, CLI options live in `src/config.ts` (`AuthProxyCliOptionsSchema`) because the command and the library share them, and shared wiring is in `src/runtime.ts`.
- Dynamic routing options are flat fields (`pathHost`, `subdomain`) instead of a nested `dynamic` object, so each one is a flag and an environment variable.
- `login` defaults to false for both foreground and service runs. `allowLoopback` (default true) mirrors the model gateway's listener policy.
- 1.6: `getWorkspaceId` reads the ambient default workspace client first, so its host fallback is covered by the shared-core parser tests rather than a direct test.
- 6.3: credentialed WebSocket headers are tested through `credentialedHeaders`, and the relay itself through a fallback route to a local echo server, because TLS upstreams cannot be stubbed locally.
- 7.1: the bearer-token file helper stays in `cli/dbx-tools/src/model-gateway/token.ts` and is reused by `dbx auth-proxy`; its log message is now command-neutral.
- 10.2 (not done, by decision): `transport.ts` `fetchDatabricks` keeps calling `fetchWorkspace` directly. It authenticates with the per-request AppKit execution-context client (OBO in Apps), and `fetchWorkspace` already owns minting and the header policy, so a per-request auth fetch would add a runtime with no behavior change.
- `--profile` reads `AUTH_PROXY_PROFILE`. `DATABRICKS_CONFIG_PROFILE` feeds `--fallback-profile`, which applies only after host and workspace-id matching and breaks ties it belongs to. Treating the project `.env` profile as a static profile sent the wrong workspace's token to apps.
- 11.2 was run with profile `FEVM-AI-TRANSFORMATION` matched by workspace id: `/` and `/api/whoami` on `ai-transformation-queue-7474644928866155.aws.databricksapps.com` returned 200 through `dbx auth-proxy`.

- App sign-in redirects (`/oidc/` paths) count as rejected credentials through the new `fetchWorkspace` `isRejected` option: one refresh, then 403 `app_credential_rejected` instead of a redirect into the workspace sign-in page.

- Forced refreshes in `@dbx-tools/auth` `TokenLifecycle` are check-lock-check: a caller that waited on the lock reuses a token another caller already refreshed, so a burst of rejected requests (401 or app sign-in redirects) causes one provider refresh per profile.

## Workflow follow-up

- Optional follow-ups to propose separately: adopting the auth-proxy route config in the AITR dev proxy, a `LakeboxAuth` adapter backed by the auth-proxy pool, a raw `/serving-endpoints/*` passthrough mounted in the model gateway, and an opt-in `--mitm` HTTPS forward-proxy mode.
- Archive the change after review and verify the archived specs under `backlog/docs/specs/`.
