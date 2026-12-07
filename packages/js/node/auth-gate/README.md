# @dbx-tools/auth-gate

Create a platform-neutral passwordless runtime with Better Auth, email
one-time passwords, passkeys, caller-provided identity policy, and persistent
storage.

For a Databricks App behind a public tunnel, use the higher-level
`authGate()` plugin from `@dbx-tools/appkit-tunnel`:

```ts
import { server } from "@databricks/appkit";
import { appkit } from "@dbx-tools/appkit";
import { email } from "@dbx-tools/email";
import { authGate, tunnelInterceptor } from "@dbx-tools/appkit-tunnel";

await appkit.createApp({
  plugins: [server(), email(), authGate({ allow: ["example.com"] })],
  interceptor: tunnelInterceptor(),
});
```

This composition gates only requests for the configured public tunnel host.
The Databricks Apps front door and local development host continue to use
AppKit identity.

## Create a direct passwordless runtime

Use this package directly when you own the HTTP routing, identity policy, and
code delivery:

```ts
import { auth, authStorage, type AuthEmailOptions } from "@dbx-tools/auth-gate";

async function deliverCode(email: string, code: string, options: AuthEmailOptions): Promise<void> {
  const endpoint = process.env.CODE_DELIVERY_URL;
  if (!endpoint) {
    throw new Error("CODE_DELIVERY_URL is required");
  }
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, code, ...options }),
  });
  if (!response.ok) {
    throw new Error(`Code delivery failed with status ${response.status}`);
  }
}

const database = await authStorage.createAuthStorage({ storage: "sqlite" });
const secret = process.env.AUTH_SECRET;
if (!secret) {
  throw new Error("AUTH_SECRET is required");
}

const runtime = await auth.createPasswordlessAuth({
  storage: database,
  baseURL: "http://localhost:8000",
  trustedOrigins: ["https://overlay.example.com"],
  appName: "My app",
  passkeyNamePrefix: "My Company",
  secret,
  logoutRedirectPath: "/",
  sessionTtlSeconds: 2_592_000,
  codeTtlSeconds: 600,
  maxAttempts: 5,
  authorizeIdentity: (email) => email.endsWith("@example.com"),
  sendCode: (email, code, options) => deliverCode(email, code, options),
});
```

Mount `runtime.handler(request)` under `runtime.basePath`, which defaults to
`/api/auth`. Use `runtime.session(headers)` when the application needs the
verified email address. Call `runtime.close()` during server shutdown so the
storage adapter can release its resources.

## Choose direct or tunnel integration

Use AppKit execution context for traffic that enters through the Databricks
Apps front door. That front door supplies platform identity and can supply an
on-behalf-of token.

Use `@dbx-tools/appkit-tunnel` when an AppKit application also has a public Portr or
FRP entrance. Its `authGate()` plugin:

- Classifies tunnel traffic by the configured `Host` header.
- Mounts login and compatibility routes on AppKit's server.
- Leaves platform front-door and local traffic ungated.
- Sends codes through the registered `@dbx-tools/email` plugin.
- Removes untrusted forwarded identity and token headers.
- Injects the verified tunnel email as request identity.

Use `@dbx-tools/auth-gate` directly for another HTTP stack or a route that
doesn't need tunnel classification. The direct runtime doesn't mount AppKit
middleware, forward identity headers, or launch a tunnel.

A passkey or email-code session proves only the configured identity. It
doesn't mint a Databricks on-behalf-of token.

## Configure storage

Better Auth stores users, sessions, OTPs, rate limits, and passkeys. Storage can
use an AppKit Lakebase pool or local SQLite:

```ts
import { authStorage } from "@dbx-tools/auth-gate";

const sqlite = await authStorage.createAuthStorage({
  storage: "sqlite",
  sqlitePath: "./data/auth.sqlite",
});
```

`storage: "auto"` prefers a supplied Lakebase pool and falls back to SQLite if
PostgreSQL startup or migration fails. It also uses SQLite when no pool is
supplied. The fallback is logged; container-local SQLite is not redeploy-safe.
This selection happens at startup only, never in the middle of a sign-in.
Explicit `storage: "lakebase"` fails instead of falling back. If SQLite cannot
open, startup fails rather than silently keeping credentials only in memory.

Better Auth migrations run under a PostgreSQL advisory lock for Lakebase or a
file lock for SQLite. Native rate-limit records are migrated into the selected
authentication database alongside users, sessions, and verification records.

For a hosted app, use Lakebase rather than a container-local SQLite file. Set
`schemaName` to isolate the native Better Auth tables and migrations from
PostgreSQL's `public` schema:

```ts
const database = await authStorage.createAuthStorage(
  { storage: "lakebase", schemaName: "app_auth" },
  lakebasePool,
);
```

The database role needs database `CREATE` permission for native schema creation
and access to that schema's tables. Keep the same database,
schema, public hostname, and authentication secret across deployments. Changing
an existing installation's schema does not migrate its users or passkeys.

## Use the compatibility routes

`POST <basePath>/logout` returns `{ ok, redirectTo }`. `GET` clears the same
session and redirects with status `303`. The redirect defaults to `/` and is
restricted to a same-origin path. Better Auth accepts only `baseURL` and
`trustedOrigins`. An arbitrary request Origin or Referer is rejected. Inside a
Databricks App, HTTPS `*.databricksapps.com` origins are accepted automatically
for the platform front door. WebAuthn still uses the configured `baseURL` host
for its RP ID and expected origin.

`GET <basePath>/status` returns the verified session status. OTP send and
verification use Better Auth's native email OTP routes under the same base
path.

## Understand authentication limits

- `authorizeIdentity` runs for normalized lowercase email addresses. An
  unauthorized code request doesn't reveal whether the address is allowed.
- The runtime stores OTP values as hashes and limits code attempts and request
  rates through Better Auth. Request counters use its native database storage,
  so separate authentication databases do not share process-global limits.
  Runtimes and replicas using the same database and schema share counters,
  including after restart. Budgets remain per client IP and endpoint; use
  separate databases or schemas when independent gates require separate budgets.
- `baseURL` determines secure-cookie behavior, the WebAuthn relying-party ID,
  and the expected passkey origin. The relying-party ID is the exact hostname,
  so sibling tunnel hosts use separate passkeys. Configure the external browser
  origin, not a private loopback address, in production.
- `passkeyNamePrefix` controls the prefix before the humanized hostname in the
  WebAuthn display name. It defaults to `appName`.
- `passkeys: false` disables WebAuthn routes and advertises email OTP as the only
  login method. Passkeys are enabled by default.
- `trustedOrigins` extends the accepted browser origins. Arbitrary `Origin` and
  `Referer` values are rejected.
- The runtime is an authentication boundary, not a Databricks authorization
  client. Downstream Databricks calls still need AppKit or another credential
  source.
