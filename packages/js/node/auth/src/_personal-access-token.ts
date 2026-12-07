import { authLogger } from "./_logging.ts";
import type { Token, TokenProvider } from "./_types.ts";

const logger = authLogger("pat");

/** Resolver for a Databricks personal access token that may change outside the process. */
export type DatabricksPersonalAccessTokenResolver = () => string | Promise<string>;

/** Provider for a configured Databricks personal access token. */
export class DatabricksPersonalAccessTokenProvider implements TokenProvider {
  constructor(
    private accessToken: string,
    private readonly resolver?: DatabricksPersonalAccessTokenResolver,
  ) {}

  async authenticate(): Promise<Token> {
    return this.token();
  }

  async login(): Promise<Token> {
    return this.token();
  }

  async refresh(): Promise<Token> {
    return this.token();
  }

  canAuthenticateSilently(): boolean {
    return true;
  }

  async canReuse(token: Token): Promise<boolean> {
    if (!this.resolver) return true;
    return token.accessToken === (await this.resolveAccessToken());
  }

  private async token(): Promise<Token> {
    const accessToken = await this.resolveAccessToken();
    logger.debug("using configured personal access token");
    return {
      accessToken,
      tokenType: "Bearer",
      scopes: [],
    };
  }

  private async resolveAccessToken(): Promise<string> {
    if (this.resolver) this.accessToken = await this.resolver();
    return this.accessToken;
  }
}
