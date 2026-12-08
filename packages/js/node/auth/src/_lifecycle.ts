import { toError } from "@dbx-tools/shared-core";

import { AuthError } from "./_errors.ts";
import { authLogger, credentialId, failureMetadata, tokenMetadata } from "./_logging.ts";
import type { CredentialStore, Token, TokenProvider } from "./_types.ts";
import type { AccessToken } from "./client.ts";
import type { AuthOptions } from "./config.ts";

const logger = authLogger("lifecycle");

/** Provider-neutral check-lock-check authentication and persistent token lifecycle. */
export class TokenLifecycle {
  constructor(
    private readonly key: string,
    private readonly provider: TokenProvider,
    private readonly store: CredentialStore,
    private readonly options: Required<AuthOptions>,
    private readonly now: () => Date = () => new Date(),
  ) {
    logger.debug("created authentication lifecycle", {
      credential: credentialId(key),
      refreshBufferMs: options.refreshBufferMs,
      lockTimeoutMs: options.lockTimeoutMs,
      loginTimeoutMs: options.loginTimeoutMs,
      silentProvider: provider.canAuthenticateSilently(),
    });
  }

  async login(): Promise<AccessToken> {
    logger.debug("interactive login requested", this.context());
    return this.withLock(async () => {
      const token = validateToken(await this.provider.login(this.options.loginTimeoutMs));
      await this.store.save(this.key, token);
      logger.debug("interactive login stored credential", {
        ...this.context(),
        token: tokenMetadata(token, this.now()),
      });
      return publicToken(token);
    });
  }

  token(signal?: AbortSignal): Promise<AccessToken> {
    return this.loadToken(false, signal);
  }

  tokenOrLogin(signal?: AbortSignal): Promise<AccessToken> {
    return this.loadToken(true, signal);
  }

  /**
   * `signal` withdraws this caller from the credential-lock queue. It never
   * cancels a renewal that already holds the lock, because other callers may be
   * waiting for that renewal's result.
   */
  async tokenWithLogin(login?: boolean, signal?: AbortSignal): Promise<AccessToken> {
    logger.debug("token requested", { ...this.context(), login: login ?? "auto" });
    if (login === true) return this.login();
    if (login === false) return this.token(signal);
    return this.tokenOrLogin(signal);
  }

  forceRefresh(login = true, signal?: AbortSignal): Promise<AccessToken> {
    logger.debug("forced refresh requested", { ...this.context(), login });
    return this.refresh(login, signal);
  }

  async logout(): Promise<void> {
    logger.debug("logout requested", this.context());
    await this.withLock(() => this.store.remove(this.key));
    logger.debug("stored credential removed", this.context());
  }

  private async loadToken(login: boolean, signal?: AbortSignal): Promise<AccessToken> {
    const existing = await this.store.load(this.key);
    const reusable = Boolean(existing && (await this.canReuse(existing)));
    logger.debug("checked credential cache", {
      ...this.context(),
      login,
      reusable,
      token: tokenMetadata(existing, this.now()),
    });
    if (existing && reusable) return publicToken(existing);
    return this.withLock(async () => {
      const current = await this.store.load(this.key);
      const currentReusable = Boolean(current && (await this.canReuse(current)));
      logger.debug("rechecked credential cache after lock", {
        ...this.context(),
        reusable: currentReusable,
        token: tokenMetadata(current, this.now()),
      });
      if (current && currentReusable) return publicToken(current);
      return this.renew(current, login);
    }, signal);
  }

  /**
   * Check-lock-check refresh. The token seen before waiting on the lock is the
   * one the caller saw rejected; when another caller already replaced it with a
   * reusable token, that token is returned instead of refreshing again, so a
   * burst of rejected requests causes one refresh.
   */
  private async refresh(login: boolean, signal?: AbortSignal): Promise<AccessToken> {
    const rejected = await this.store.load(this.key);
    return this.withLock(async () => {
      const current = await this.store.load(this.key);
      if (
        current &&
        current.accessToken !== rejected?.accessToken &&
        (await this.canReuse(current))
      ) {
        logger.debug("reused credential refreshed while waiting for lock", {
          ...this.context(),
          token: tokenMetadata(current, this.now()),
        });
        return publicToken(current);
      }
      return this.renew(current, login);
    }, signal);
  }

  private async renew(current: Token | undefined, login: boolean): Promise<AccessToken> {
    let token: Token;
    if (current) {
      logger.debug("refreshing stored credential", {
        ...this.context(),
        loginFallback: login,
        token: tokenMetadata(current, this.now()),
      });
      try {
        token = await this.provider.refresh(current);
      } catch (error) {
        logger.debug("credential refresh failed", {
          ...this.context(),
          loginFallback: login,
          ...failureMetadata(toError(error)),
        });
        if (!login) throw error;
        logger.debug("falling back to interactive login", this.context());
        token = await this.provider.login(this.options.loginTimeoutMs);
      }
    } else if (this.provider.canAuthenticateSilently()) {
      logger.debug("attempting silent credential acquisition", {
        ...this.context(),
        loginFallback: login,
      });
      try {
        token = await this.provider.authenticate(this.options.loginTimeoutMs);
      } catch (error) {
        logger.debug("silent credential acquisition failed", {
          ...this.context(),
          loginFallback: login,
          ...failureMetadata(toError(error)),
        });
        if (!login) throw error;
        logger.debug("falling back to interactive login", this.context());
        token = await this.provider.login(this.options.loginTimeoutMs);
      }
    } else if (login) {
      logger.debug("provider requires interactive login", this.context());
      token = await this.provider.login(this.options.loginTimeoutMs);
    } else {
      throw new AuthError(
        "oauth",
        "No stored credential is available and interactive login is disabled",
      );
    }
    token = validateToken(token, current);
    logger.debug("credential acquisition completed", {
      ...this.context(),
      token: tokenMetadata(token, this.now()),
    });
    await this.store.save(this.key, token);
    logger.debug("credential saved", this.context());
    return publicToken(token);
  }

  private async canReuse(token: Token): Promise<boolean> {
    if (!isValid(token, this.now())) return false;
    if (
      token.expiry &&
      Date.parse(token.expiry) - this.now().getTime() <= this.options.refreshBufferMs
    ) {
      return false;
    }
    return (await this.provider.canReuse?.(token)) ?? true;
  }

  private async withLock<T>(action: () => Promise<T>, signal?: AbortSignal): Promise<T> {
    logger.debug("waiting for credential lock", this.context());
    // Omit the timeout (wait indefinitely) unless a positive cap is configured.
    // The holder may run for minutes; the caller owns the overall request budget
    // and the lock is always released when `action` settles (success or error).
    const lockTimeoutMs = this.options.lockTimeoutMs > 0 ? this.options.lockTimeoutMs : undefined;
    const lease = await this.store.acquireLock(this.key, lockTimeoutMs, signal);
    logger.debug("credential lock acquired", this.context());
    let failure: unknown;
    try {
      return await action();
    } catch (error) {
      failure = error;
      throw error;
    } finally {
      try {
        await this.store.releaseLock(lease);
        logger.debug("credential lock released", this.context());
      } catch (releaseError) {
        logger.debug("credential lock release failed", {
          ...this.context(),
          ...failureMetadata(toError(releaseError)),
        });
        if (failure === undefined) throw releaseError;
      }
    }
  }

  private context(): Record<string, unknown> {
    return { credential: credentialId(this.key) };
  }
}

export function publicToken(token: Token): AccessToken {
  return {
    accessToken: token.accessToken,
    tokenType: token.tokenType,
    ...(token.expiry ? { expiry: token.expiry } : {}),
    scopes: [...token.scopes],
  };
}

export function validateToken(token: Token, previous?: Token): Token {
  if (!token.accessToken.trim()) {
    throw new AuthError("oauth", "Token response did not contain an access token");
  }
  return {
    accessToken: token.accessToken,
    tokenType: token.tokenType || "Bearer",
    refreshToken: token.refreshToken ?? previous?.refreshToken,
    expiry: token.expiry,
    scopes: token.scopes.length ? [...token.scopes] : [...(previous?.scopes ?? [])],
  };
}

function isValid(token: Token, now: Date): boolean {
  return Boolean(token.accessToken) && (!token.expiry || Date.parse(token.expiry) > now.getTime());
}
