import { toError } from "@dbx-tools/shared-core";
import * as oauth from "oauth4webapi";

import { AuthError } from "./_errors.ts";
import { authLogger, failureMetadata, tokenMetadata } from "./_logging.ts";
import type { Token, TokenProvider } from "./_types.ts";

const logger = authLogger("service-principal");

/** Client-credentials inputs and transport options for Databricks OAuth. */
export interface DatabricksServicePrincipalConfig {
  tokenEndpoint: string;
  clientId: string;
  clientSecret: string;
  scopes: string[];
  groupId?: string;
  fetch?: typeof globalThis.fetch;
  allowInsecureRequests?: boolean;
  resolveCredentials?: DatabricksServicePrincipalCredentialResolver;
}

/** File-backed client credentials that may change outside the process. */
export interface DatabricksServicePrincipalCredentials {
  clientId: string;
  clientSecret: string;
}

/** Resolver for service-principal credentials that may change outside the process. */
export type DatabricksServicePrincipalCredentialResolver = () =>
  DatabricksServicePrincipalCredentials | Promise<DatabricksServicePrincipalCredentials>;

/** Databricks service-principal provider backed by client credentials. */
export class DatabricksServicePrincipalProvider implements TokenProvider {
  private readonly authorizationServer: oauth.AuthorizationServer;
  private readonly requestOptions: oauth.HttpRequestOptions<string, URLSearchParams>;
  private credentials: DatabricksServicePrincipalCredentials;

  constructor(private readonly config: DatabricksServicePrincipalConfig) {
    this.authorizationServer = {
      issuer: new URL(config.tokenEndpoint).origin,
      token_endpoint: config.tokenEndpoint,
    };
    this.credentials = { clientId: config.clientId, clientSecret: config.clientSecret };
    this.requestOptions = {
      ...(config.fetch ? { [oauth.customFetch]: config.fetch as typeof globalThis.fetch } : {}),
      ...(config.allowInsecureRequests ? { [oauth.allowInsecureRequests]: true } : {}),
    };
  }

  authenticate(): Promise<Token> {
    return this.acquire();
  }

  login(): Promise<Token> {
    return this.acquire();
  }

  refresh(): Promise<Token> {
    return this.acquire();
  }

  canAuthenticateSilently(): boolean {
    return true;
  }

  async canReuse(): Promise<boolean> {
    if (!this.config.resolveCredentials) return true;
    const credentials = await this.config.resolveCredentials();
    return (
      credentials.clientId === this.credentials.clientId &&
      credentials.clientSecret === this.credentials.clientSecret
    );
  }

  private async acquire(): Promise<Token> {
    const credentials = this.config.resolveCredentials
      ? await this.config.resolveCredentials()
      : this.credentials;
    const client: oauth.Client = { client_id: credentials.clientId };
    logger.debug("requesting service-principal token", {
      tokenOrigin: new URL(this.config.tokenEndpoint).origin,
      scopeCount: this.config.scopes.length,
      hasGroupId: Boolean(this.config.groupId),
      allowInsecureRequests: Boolean(this.config.allowInsecureRequests),
    });
    try {
      const response = await oauth.clientCredentialsGrantRequest(
        this.authorizationServer,
        client,
        oauth.ClientSecretBasic(credentials.clientSecret),
        {
          scope: [...new Set(this.config.scopes)].sort().join(" "),
          ...(this.config.groupId ? { assume_group: this.config.groupId } : {}),
        },
        this.requestOptions,
      );
      const value = await oauth.processClientCredentialsResponse(
        this.authorizationServer,
        client,
        response,
      );
      this.credentials = credentials;
      const token = {
        accessToken: value.access_token,
        tokenType: value.token_type.toLowerCase() === "bearer" ? "Bearer" : value.token_type,
        ...(value.expires_in !== undefined
          ? { expiry: new Date(Date.now() + value.expires_in * 1000).toISOString() }
          : {}),
        scopes: value.scope?.split(/\s+/).filter(Boolean) ?? [...this.config.scopes],
      };
      logger.debug("received service-principal token", { token: tokenMetadata(token) });
      return token;
    } catch (cause) {
      logger.debug("service-principal token request failed", {
        ...failureMetadata(toError(cause)),
      });
      throw new AuthError("oauth", "Databricks service-principal authentication failed", {
        cause,
      });
    }
  }
}
