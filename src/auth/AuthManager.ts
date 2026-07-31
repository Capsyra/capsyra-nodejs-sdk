import {CapsyraAuthError} from '../http/errors';
import {AuthConfig, TokenChangeListener, TokenSet} from './types';

const SAFETY_MARGIN_MS = 5_000;
const DEFAULT_EXPIRES_IN_SECONDS = 3600;

interface RawTokenResponse {
  token_type?: string;
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  message?: string;
  error?: string;
}

/**
 * Handles the OAuth2 dance against `/auth` + `/token` and keeps the current
 * access token fresh. `/auth` and `/token` are mounted at the API host root,
 * not under `/api` — see README "Known backend quirks".
 */
export class AuthManager {
  private readonly rootUrl: string;
  private tokens?: TokenSet;
  private pendingAcquire?: Promise<string>;

  constructor(
    baseUrl: string,
    private readonly config: AuthConfig,
    private readonly onTokenChange?: TokenChangeListener,
  ) {
    this.rootUrl = baseUrl.replace(/\/+$/, '');
    if (config.grantType === 'token') {
      this.tokens = {
        accessToken: config.accessToken,
        refreshToken: config.refreshToken,
        expiresAt: config.expiresAt ?? 0,
      };
    }
  }

  /**
   * Builds the URL to send an end user to for the authorization_code flow.
   * `/auth` requires an authenticated browser session on the API host — this
   * is a human login-then-redirect step, not something an M2M SDK call can do.
   */
  getAuthorizationUrl(options?: {state?: string}): string {
    if (this.config.grantType !== 'authorization_code') {
      throw new CapsyraAuthError(
        'getAuthorizationUrl() requires auth.grantType "authorization_code".',
      );
    }
    const url = new URL(`${this.rootUrl}/auth`);
    url.searchParams.set('client_id', this.config.clientId);
    url.searchParams.set('redirect_uri', this.config.redirectUri);
    if (options?.state) url.searchParams.set('state', options.state);
    return url.toString();
  }

  /** Exchange the `code` param the API redirected back to `redirectUri` with, for tokens. */
  async loginWithCode(code: string): Promise<TokenSet> {
    return this.requestTokenSet(
      new URLSearchParams({grant_type: 'authorization_code', code}),
    );
  }

  /** Force a refresh using the current refresh token (normally not needed — `getAccessToken` does this automatically). */
  async refreshAccessToken(): Promise<TokenSet> {
    if (!this.tokens?.refreshToken) {
      throw new CapsyraAuthError('No refresh token available to refresh with.');
    }
    return this.requestTokenSet(
      new URLSearchParams({
        grant_type: 'refresh_token',
        refresh_token: this.tokens.refreshToken,
      }),
      {keepExistingRefreshToken: true},
    );
  }

  /** Replace the current token set, e.g. after loading persisted tokens from storage. */
  setTokens(tokens: {
    accessToken: string;
    refreshToken?: string;
    expiresAt: number;
  }): void {
    this.tokens = {...tokens};
  }

  getTokens(): TokenSet | undefined {
    return this.tokens;
  }

  async getAccessToken(): Promise<string> {
    if (this.tokens && !this.isExpired(this.tokens)) {
      return this.tokens.accessToken;
    }
    if (!this.pendingAcquire) {
      this.pendingAcquire = this.acquireToken().finally(() => {
        this.pendingAcquire = undefined;
      });
    }
    return this.pendingAcquire;
  }

  private isExpired(tokens: TokenSet): boolean {
    return Date.now() >= tokens.expiresAt - SAFETY_MARGIN_MS;
  }

  private async acquireToken(): Promise<string> {
    if (this.config.grantType === 'client_credentials') {
      const tokenSet = await this.requestTokenSet(
        new URLSearchParams({
          grant_type: 'client_credentials',
          client_id: this.config.clientId,
          client_secret: this.config.clientSecret,
        }),
      );
      return tokenSet.accessToken;
    }
    if (this.tokens?.refreshToken) {
      const tokenSet = await this.refreshAccessToken();
      return tokenSet.accessToken;
    }
    if (this.tokens) {
      // No refresh token to fall back on (e.g. a bare access token was supplied
      // manually) — return it as-is and let the API itself reject it if invalid.
      return this.tokens.accessToken;
    }
    throw new CapsyraAuthError(
      'Not authenticated: call loginWithCode(code) first when using the authorization_code grant.',
    );
  }

  private async requestTokenSet(
    body: URLSearchParams,
    options?: {keepExistingRefreshToken?: boolean},
  ): Promise<TokenSet> {
    let response: Response;
    try {
      response = await fetch(`${this.rootUrl}/token`, {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body,
      });
    } catch (err) {
      throw new CapsyraAuthError(
        `Failed to reach the token endpoint: ${(err as Error).message}`,
      );
    }

    const text = await response.text();
    let parsed: RawTokenResponse | undefined;
    try {
      parsed = text ? (JSON.parse(text) as RawTokenResponse) : undefined;
    } catch {
      parsed = undefined;
    }

    // The token endpoint's error paths don't reliably return 4xx (some fall
    // through to a plain 500) — check for a usable access_token rather than
    // trusting response.ok alone.
    if (!parsed?.access_token) {
      const message =
        parsed?.message ??
        parsed?.error ??
        `Token request failed with status ${response.status}`;
      throw new CapsyraAuthError(message, {
        status: response.status,
        body: parsed ?? text,
      });
    }

    const expiresAt =
      Date.now() + (parsed.expires_in ?? DEFAULT_EXPIRES_IN_SECONDS) * 1000;
    const tokenSet: TokenSet = {
      accessToken: parsed.access_token,
      refreshToken:
        parsed.refresh_token ??
        (options?.keepExistingRefreshToken
          ? this.tokens?.refreshToken
          : undefined),
      expiresAt,
    };
    this.tokens = tokenSet;
    this.onTokenChange?.(tokenSet);
    return tokenSet;
  }
}
