import {HttpClient} from '../http/HttpClient';
import {pathId} from '../http/pathId';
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

/**
 * Only the fields `UpdateOmniCapsuleInput` names, and only those set: `null`
 * stays, `undefined` is left out so the value just read is kept. TypeScript
 * also accepts a whole `OmniCapsule` for it, whose stale fields would
 * otherwise overwrite the ones just read: below ADMIN the API answers 400 to
 * them, and for an ADMIN it writes them (reopening a capsule closed since).
 */
function updatableFields(
  changes: UpdateOmniCapsuleInput,
): UpdateOmniCapsuleInput {
  const fields: UpdateOmniCapsuleInput = {};
  if (changes.name !== undefined) fields.name = changes.name;
  if (changes.description !== undefined) {
    fields.description = changes.description;
  }
  if (changes.externalReference !== undefined) {
    fields.externalReference = changes.externalReference;
  }
  return fields;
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
    return this.http.getOrNull<OmniCapsule>(`/omnicapsule/${pathId(id)}`);
  }

  /**
   * Reads the capsule, then sends it back to `PUT /omnicapsule` (id in the
   * body) with `changes` on top. The API skips a field sent with the value it
   * already has and ignores server-set ones, so only what `changes` changes is
   * written. `null` clears `description` or `externalReference`; `name` can't
   * be emptied. Only `name`, `description` and `externalReference` are taken
   * from `changes`, the fields a caller below ADMIN may change; below ADMIN,
   * any other changed field answers 400.
   *
   * A field someone else changes between the read and the write is sent back
   * with the value read, so it counts as changed: below ADMIN that answers
   * 400, and for an ADMIN it writes the value read back.
   *
   * Throws an `Error` if the capsule doesn't exist or isn't visible to the
   * caller, and a `CapsyraApiError` with status 403 if the caller may view it
   * but not edit it.
   */
  async update(
    id: number,
    changes: UpdateOmniCapsuleInput,
  ): Promise<OmniCapsule> {
    const current = await this.get(id);
    if (!current) {
      throw new Error(`OmniCapsule ${id} not found.`);
    }
    return this.http.requestJson<OmniCapsule>('PUT', '/omnicapsule', {
      body: {...current, ...updatableFields(changes)},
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
      `/omnicapsule/${pathId(id)}/deprecate`,
      {
        headers: otpHeaders(options),
      },
    );
  }

  async close(id: number): Promise<MessageResult> {
    return this.http.requestJson<MessageResult>(
      'DELETE',
      `/omnicapsule/${pathId(id)}/close`,
    );
  }

  async reopen(id: number): Promise<MessageResult> {
    return this.http.requestJson<MessageResult>(
      'POST',
      `/omnicapsule/${pathId(id)}/reopen`,
    );
  }
}
