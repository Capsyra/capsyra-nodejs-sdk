import {HttpClient} from '../http/HttpClient';
import {OtpOptions} from '../types/common';
import {
  CreatedOAuthClient,
  CreateOAuthClientInput,
  OAuthClient,
  User,
} from '../types/user';

function otpHeaders(options?: OtpOptions): Record<string, string> | undefined {
  return options?.otpToken ? {'X-OTP-Token': options.otpToken} : undefined;
}

/**
 * OAuth client management (`/user/oauth-clients`) requires an already
 * logged-in, interactive user token — typically obtained via the
 * authorization_code grant — since it's how a human account provisions the
 * client_id/secret pair later used for machine-to-machine `client_credentials`
 * logins. `client_credentials` (M2M) tokens are hard-blocked (403) from
 * calling `create`/`delete` here, regardless of `otpToken` — provisioning new
 * credentials always requires an interactive, 2FA-verified session.
 */
class OAuthClientsResource {
  constructor(private readonly http: HttpClient) {}

  async list(): Promise<OAuthClient[]> {
    return this.http.requestJson<OAuthClient[]>('GET', '/user/oauth-clients');
  }

  /**
   * `clientSecret` is only ever returned here, in plaintext, exactly once.
   * Not callable with a `client_credentials` token — see class doc.
   */
  async create(
    input: CreateOAuthClientInput,
    options?: OtpOptions,
  ): Promise<CreatedOAuthClient> {
    return this.http.requestJson<CreatedOAuthClient>(
      'POST',
      '/user/oauth-clients',
      {
        body: input,
        headers: otpHeaders(options),
      },
    );
  }

  async delete(clientId: string, options?: OtpOptions): Promise<boolean> {
    return this.http.requestJson<boolean>(
      'DELETE',
      `/user/oauth-clients/${clientId}`,
      {
        headers: otpHeaders(options),
      },
    );
  }
}

export class UsersResource {
  readonly oauthClients: OAuthClientsResource;

  constructor(private readonly http: HttpClient) {
    this.oauthClients = new OAuthClientsResource(http);
  }

  async getCurrentUser(): Promise<User> {
    return this.http.requestJson<User>('GET', '/user/current');
  }
}
