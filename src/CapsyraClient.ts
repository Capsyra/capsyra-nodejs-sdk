import {AuthManager} from './auth/AuthManager';
import {AuthConfig, TokenChangeListener, TokenSet} from './auth/types';
import {HttpClient} from './http/HttpClient';
import {DownloadRequestsResource} from './resources/DownloadRequests';
import {FilesResource} from './resources/Files';
import {OmniCapsulesResource} from './resources/OmniCapsules';
import {PoliciesResource} from './resources/Policies';
import {UsersResource} from './resources/Users';

export interface CapsyraClientOptions {
  /** e.g. `https://api.capsyra.com` — no trailing slash or `/api` suffix needed. */
  baseUrl: string;
  auth: AuthConfig;
  /** Called whenever a new token set is obtained, so it can be persisted. */
  onTokenChange?: TokenChangeListener;
}

/**
 * Entry point for the Capsyra SDK. See the README for the two login flows
 * (authorization_code vs. client_credentials) and end-to-end examples.
 */
export class CapsyraClient {
  readonly auth: AuthManager;
  readonly omniCapsules: OmniCapsulesResource;
  readonly files: FilesResource;
  readonly downloadRequests: DownloadRequestsResource;
  readonly policies: PoliciesResource;
  readonly users: UsersResource;

  constructor(options: CapsyraClientOptions) {
    this.auth = new AuthManager(
      options.baseUrl,
      options.auth,
      options.onTokenChange,
    );
    const http = new HttpClient(options.baseUrl, this.auth);

    this.omniCapsules = new OmniCapsulesResource(http);
    this.downloadRequests = new DownloadRequestsResource(http);
    this.files = new FilesResource(http, this.downloadRequests);
    this.policies = new PoliciesResource(http);
    this.users = new UsersResource(http);
  }

  /** Current token set, if any — for persisting session state between process runs. */
  getTokens(): TokenSet | undefined {
    return this.auth.getTokens();
  }
}
