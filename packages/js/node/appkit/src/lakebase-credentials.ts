import { type AppKitApi, ConfigurationError, lakebase, server } from "@databricks/appkit";
import {
  createBearerToken,
  listenerAccess,
  loadOrCreateBearerTokenFile,
} from "@dbx-tools/auth-fetch";
import { connectionUri } from "@dbx-tools/postgres";
import {
  LAKEBASE_CONNECTION_ROUTE,
  LakebaseConnectionRequestSchema,
  LakebaseConnectionResponseSchema,
  type LakebaseCredentialsOptions,
  type LakebaseCredentialsError,
} from "@dbx-tools/shared-appkit";
import { log } from "@dbx-tools/shared-core";

import { runAsServicePrincipal } from "./identity.ts";

type CredentialPlugins = [ReturnType<typeof server>, ReturnType<typeof lakebase>];
type CredentialApi = AppKitApi<CredentialPlugins>;
type CredentialApp = {
  readonly server: Pick<CredentialApi["server"], "extend" | "getServer">;
  readonly lakebase: Pick<CredentialApi["lakebase"], "pool" | "getPgConfig">;
};
type Authorization = ReturnType<typeof listenerAccess>;
type Connection = Omit<Parameters<typeof connectionUri>[0], "password">;

interface CredentialBroker {
  readonly authorizations: Set<Authorization>;
  readonly connection: Connection;
  readonly password: ReturnType<CredentialApp["lakebase"]["getPgConfig"]>["password"];
  routeRegistered: boolean;
}

const brokers = new WeakMap<CredentialApp["lakebase"]["pool"], CredentialBroker>();

/** In-process consumer identification for broker startup diagnostics. */
export interface LakebaseConnectionEndpointOptions {
  /** Optional plugin or service identifier; never include secrets. */
  readonly consumerId?: string;
}

/** One minted bearer token and its access to the app-owned connection route. */
export interface LakebaseConnectionEndpoint {
  /** One bearer token minted when this endpoint handle is created. */
  readonly bearerToken: string;
  /** Resolve the local endpoint after the native AppKit server starts listening. */
  getUrl(): URL;
  /** Revoke this handle's token, including pending credential deliveries. */
  revoke(): void;
}

/**
 * Install the native broker route before the HTTP listener starts, without
 * authorizing a consumer or minting a token. Lazy sidecars can then prepare
 * their storage and call `createConnectionEndpoint` after the server listens.
 */
export function prepareConnectionEndpoint(app: CredentialApp): void {
  const broker = credentialBroker(app);
  registerCredentialRoute(app, broker);
}

/**
 * Create one consumer's authenticated connection endpoint before AppKit listens.
 * Each call mints exactly one token; consumers share the captured native provider
 * and HTTP route, while revocation affects only the returned handle's token.
 */
export function createConnectionEndpoint(
  app: CredentialApp,
  options: LakebaseConnectionEndpointOptions = {},
): LakebaseConnectionEndpoint {
  if (options.consumerId !== undefined && !/^[a-z][a-z0-9-]{0,63}$/.test(options.consumerId)) {
    throw new ConfigurationError(
      "Lakebase connection endpoint consumerId must be a short identifier.",
    );
  }
  const broker = credentialBroker(app);
  const bearerToken = createBearerToken();
  const revoke = registerCredentialToken(app, broker, bearerToken);
  if (options.consumerId) {
    log.logger("appkit/lakebase").info("Connection broker consumer registered", {
      consumerId: options.consumerId,
    });
  }
  return {
    bearerToken,
    getUrl() {
      const address = app.server.getServer().address();
      if (!address || typeof address === "string") {
        throw new ConfigurationError(
          "The Lakebase connection endpoint requires a listening TCP server.",
        );
      }
      const host =
        address.address === "0.0.0.0"
          ? "127.0.0.1"
          : address.address === "::"
            ? "::1"
            : address.address;
      const authority = address.family === "IPv6" ? `[${host}]` : host;
      return new URL(LAKEBASE_CONNECTION_ROUTE, `http://${authority}:${address.port}`);
    },
    revoke,
  };
}

/** Register the persistent app-owned broker before native AppKit starts listening. */
export async function registerLakebaseCredentials(
  app: CredentialApp,
  options: LakebaseCredentialsOptions,
): Promise<void> {
  // Validate and capture the native provider before touching the token file.
  const broker = credentialBroker(app);
  let bearerToken: string;
  try {
    bearerToken = await loadOrCreateBearerTokenFile(options.bearerTokenFile, {
      includePathInNotice: false,
    });
  } catch {
    throw new ConfigurationError("lakebaseCredentials bearer token file could not be initialized.");
  }
  registerCredentialToken(app, broker, bearerToken);
}

/**
 * Authorize one process-scoped broker token and return an idempotent revoker.
 *
 * The caller owns token generation and lifetime. Revocation prevents subsequent
 * requests and responses whose password provider was still pending.
 */
export function registerLakebaseCredentialToken(
  app: CredentialApp,
  bearerToken: string,
): () => void {
  return registerCredentialToken(app, credentialBroker(app), bearerToken);
}

function credentialBroker(app: CredentialApp): CredentialBroker {
  // Native AppKit guards even reading app-only plugin exports in caller scope.
  // Lazy consumers reuse the application broker, not the caller's credentials.
  const key = runAsServicePrincipal(() => app.lakebase.pool);
  const existing = brokers.get(key);
  if (existing) return existing;

  try {
    const config = runAsServicePrincipal(() => app.lakebase.getPgConfig());
    const password = config.password;
    // Snapshot only URI-representable target fields, never request-selected
    // values or an environment that another component could change later.
    const { host, port, database, user, ssl } = config;
    const connection = {
      host,
      port,
      database,
      user,
      ssl: ssl && typeof ssl === "object" ? { ...ssl } : ssl,
    } satisfies Connection;
    connectionUri({ ...connection, password: "configuration-check" });
    if (
      typeof password !== "function" &&
      !LakebaseConnectionResponseSchema.shape.password.safeParse(password).success
    ) {
      throw new Error("Missing password provider.");
    }
    const broker: CredentialBroker = {
      authorizations: new Set(),
      connection,
      password,
      routeRegistered: false,
    };
    brokers.set(key, broker);
    return broker;
  } catch {
    throw new ConfigurationError(
      "lakebaseCredentials requires a usable native Lakebase connection and password provider with URI-compatible TLS.",
    );
  }
}

function registerCredentialToken(
  app: CredentialApp,
  broker: CredentialBroker,
  bearerToken: string,
): () => void {
  if (typeof bearerToken !== "string" || !bearerToken.trim()) {
    throw new ConfigurationError("A nonempty Lakebase credential broker token is required.");
  }
  registerCredentialRoute(app, broker);
  const authorization = listenerAccess({ allowLoopback: false, bearerToken });
  broker.authorizations.add(authorization);
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    broker.authorizations.delete(authorization);
  };
}

function registerCredentialRoute(app: CredentialApp, broker: CredentialBroker): void {
  if (broker.routeRegistered) return;
  app.server.extend((expressApp) => {
    expressApp.all(LAKEBASE_CONNECTION_ROUTE, (request, response) => {
      const unauthorized = (): void => {
        response.setHeader("WWW-Authenticate", "Bearer");
        response.status(401).json({ error: "Unauthorized." } satisfies LakebaseCredentialsError);
      };
      response.setHeader("Cache-Control", "no-store");
      const authorization =
        typeof request.headers.authorization === "string"
          ? request.headers.authorization
          : undefined;
      if (!isAuthorized(broker, authorization)) {
        unauthorized();
        return;
      }
      if (request.method !== "POST") {
        response.setHeader("Allow", "POST");
        response.status(405).json({ error: "Use POST." } satisfies LakebaseCredentialsError);
        return;
      }
      const hasBody =
        request.headers["transfer-encoding"] !== undefined ||
        (request.headers["content-length"] !== undefined &&
          request.headers["content-length"] !== "0");
      if (
        Object.keys(request.query).length > 0 ||
        (hasBody && !request.is("application/json")) ||
        !LakebaseConnectionRequestSchema.safeParse(request.body).success
      ) {
        response
          .status(400)
          .json({ error: "Invalid credential request." } satisfies LakebaseCredentialsError);
        return;
      }

      // Express 4 does not handle rejected promises returned by route handlers.
      void (async () => {
        const value = await runAsServicePrincipal(() =>
          typeof broker.password === "function" ? broker.password() : broker.password,
        );
        // A sidecar can revoke its token while the native provider is pending.
        if (!isAuthorized(broker, authorization)) {
          unauthorized();
          return;
        }
        const resolvedPassword = LakebaseConnectionResponseSchema.shape.password.parse(value);
        const uri = connectionUri({ ...broker.connection, password: resolvedPassword });
        response.json(
          LakebaseConnectionResponseSchema.parse({
            host: broker.connection.host,
            port: broker.connection.port,
            database: broker.connection.database,
            user: broker.connection.user,
            password: resolvedPassword,
            sslmode: new URL(uri).searchParams.get("sslmode"),
            uri,
          }),
        );
      })().catch(() => {
        response
          .status(503)
          .json({ error: "Lakebase credential unavailable." } satisfies LakebaseCredentialsError);
      });
    });
  });
  broker.routeRegistered = true;
}

function isAuthorized(broker: CredentialBroker, authorization: string | undefined): boolean {
  return [...broker.authorizations].some((allow) => allow({ authorization }));
}
