import {AccountBasic} from './common';

export interface User {
  id: number;
  name: string;
  email: string;
  role: number;
  disabled: boolean;
  language?: string;
  account?: AccountBasic;
  createdDate?: string;
  modifiedDate?: string;
}

export interface OAuthClient {
  clientId: string;
  clientSecretEnd: string;
  allowedUrls: string[];
}

export interface CreatedOAuthClient {
  clientId: string;
  /** Returned in plaintext exactly once, at creation time — store it now, it cannot be retrieved later. */
  clientSecret: string;
  clientSecretEnd: string;
}

export interface CreateOAuthClientInput {
  /** Redirect/callback URLs allowed for the authorization_code flow with this client. */
  allowedUrls: string[];
}
