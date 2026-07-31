export interface ClientCredentialsAuthConfig {
  grantType: 'client_credentials';
  clientId: string;
  clientSecret: string;
}

export interface AuthorizationCodeAuthConfig {
  grantType: 'authorization_code';
  clientId: string;
  redirectUri: string;
}

/** Resume a session from previously persisted tokens instead of logging in again. */
export interface TokenAuthConfig {
  grantType: 'token';
  accessToken: string;
  refreshToken?: string;
  /** Unix milliseconds. Omit if unknown — the token is then treated as already expired. */
  expiresAt?: number;
}

export type AuthConfig =
  | ClientCredentialsAuthConfig
  | AuthorizationCodeAuthConfig
  | TokenAuthConfig;

export interface TokenSet {
  accessToken: string;
  refreshToken?: string;
  /** Unix milliseconds. */
  expiresAt: number;
}

export type TokenChangeListener = (tokens: TokenSet) => void;
