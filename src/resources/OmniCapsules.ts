import {HttpClient} from '../http/HttpClient';
import {buildListQuery} from '../http/query';
import {
  CountResult,
  ListQuery,
  MessageResult,
  OtpOptions,
} from '../types/common';
import {
  CreateOmniCapsuleInput,
  OmniCapsule,
  OmniCapsuleFilter,
  UpdateOmniCapsuleInput,
} from '../types/omnicapsule';

function otpHeaders(options?: OtpOptions): Record<string, string> | undefined {
  return options?.otpToken ? {'X-OTP-Token': options.otpToken} : undefined;
}

export class OmniCapsulesResource {
  constructor(private readonly http: HttpClient) {}

  /** Requires at least one replica in `input.policy` — see `CreateOmniCapsuleInput`. */
  async create(input: CreateOmniCapsuleInput): Promise<OmniCapsule> {
    return this.http.requestJson<OmniCapsule>('POST', '/omnicapsule', {
      body: input,
    });
  }

  async list(query?: ListQuery<OmniCapsuleFilter>): Promise<OmniCapsule[]> {
    return this.http.requestJson<OmniCapsule[]>('GET', '/omnicapsule', {
      query: buildListQuery(query),
    });
  }

  /**
   * As of this writing, `GET /omnicapsule?count=1` throws a 500 in the
   * backend (`items.filter is not a function` — the controller doesn't
   * handle the count-mode response shape for this endpoint). Confirmed by
   * testing against a live server; not something the SDK can work around.
   * `files.list()`'s count mode is unaffected.
   */
  async count(query?: ListQuery<OmniCapsuleFilter>): Promise<number> {
    const result = await this.http.requestJson<CountResult>(
      'GET',
      '/omnicapsule',
      {
        query: buildListQuery(query, {count: true}),
      },
    );
    return result.count;
  }

  /** Returns `null` if not found, or if found but not visible to the caller. */
  async get(id: number): Promise<OmniCapsule | null> {
    return this.http.getOrNull<OmniCapsule>(`/omnicapsule/${id}`);
  }

  /**
   * `PUT /omnicapsule` behaves differently depending on the caller's role:
   * for ACCOUNT_OWNER and above it persists the request body verbatim
   * (including `policy` — a body missing `policy.replicas` is rejected with
   * "At least one replica must be provided"), while for lower roles it only
   * ever applies `name`/`description`/`externalReference` on top of the
   * stored item. To behave like a real partial update either way, this
   * fetches the current OmniCapsule first and sends the full object back
   * with `input` merged on top.
   */
  async update(
    id: number,
    input: UpdateOmniCapsuleInput,
  ): Promise<OmniCapsule> {
    const current = await this.get(id);
    if (!current) {
      throw new Error(`OmniCapsule ${id} not found.`);
    }
    return this.http.requestJson<OmniCapsule>('PUT', '/omnicapsule', {
      body: {...current, ...input},
    });
  }

  /**
   * Closes the capsule AND deprecates (immediately expires) every file
   * version in it. `options.otpToken` is only checked for human sessions
   * below ADMIN role — `client_credentials` (M2M) callers skip the OTP
   * check entirely.
   */
  async deprecate(id: number, options?: OtpOptions): Promise<MessageResult> {
    return this.http.requestJson<MessageResult>(
      'DELETE',
      `/omnicapsule/${id}/deprecate`,
      {
        headers: otpHeaders(options),
      },
    );
  }

  async close(id: number): Promise<MessageResult> {
    return this.http.requestJson<MessageResult>(
      'DELETE',
      `/omnicapsule/${id}/close`,
    );
  }

  async reopen(id: number): Promise<MessageResult> {
    return this.http.requestJson<MessageResult>(
      'POST',
      `/omnicapsule/${id}/reopen`,
    );
  }
}
