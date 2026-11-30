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

  /**
   * Requires a non-empty `name` and at least one replica in `input.policy` —
   * see `CreateOmniCapsuleInput`. Without `policy.retention` or `policy.ttl`
   * the capsule keeps its files for 5 years (`"P5Y"`).
   */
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
   * Changes only the fields in `changes` (`PUT /omnicapsule/{id}`): a field
   * left out keeps its value, `null` clears `description` or
   * `externalReference`, and `name` can't be emptied. Below ADMIN, only
   * `name`, `description` and `externalReference` may be sent; the API
   * answers 400 to any other field. Resolves to the updated OmniCapsule.
   * Throws a `CapsyraApiError` with status 404 if the capsule doesn't exist
   * or isn't visible to the caller.
   */
  async update(
    id: number,
    changes: UpdateOmniCapsuleInput,
  ): Promise<OmniCapsule> {
    return this.http.requestJson<OmniCapsule>('PUT', `/omnicapsule/${id}`, {
      body: changes,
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
