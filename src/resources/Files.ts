import {readFile} from 'node:fs/promises';
import {HttpClient} from '../http/HttpClient';
import {buildListQuery} from '../http/query';
import {ListQuery, MessageResult, OtpOptions} from '../types/common';
import {
  DownloadedFile,
  DownloadRequest,
  DownloadRequestResult,
} from '../types/downloadRequest';
import {
  FileListFilter,
  FileQueryOptions,
  FileTag,
  FileTraceEvent,
  FileTraceFilter,
  FileVersion,
  FileVersionsByKey,
  UploadFileInput,
  UploadOptions,
} from '../types/file';
import {sha256Hex} from '../utils/hash';
import {Tags} from '../utils/tags';
import {DownloadRequestsResource} from './DownloadRequests';

function otpHeaders(options?: OtpOptions): Record<string, string> | undefined {
  return options?.otpToken ? {'X-OTP-Token': options.otpToken} : undefined;
}

function toMillis(value: Date | number): number {
  return value instanceof Date ? value.getTime() : value;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

const MAX_FILES_PER_UPLOAD = 10;

export class FilesResource {
  constructor(
    private readonly http: HttpClient,
    private readonly downloadRequests: DownloadRequestsResource,
  ) {}

  /**
   * Uploads up to 10 files to an OmniCapsule in one call (a hard limit
   * enforced by the API). Encryption is handled entirely server-side over
   * TLS — the SDK does not need to encrypt file bytes itself.
   *
   * Unless `options.skipLocalHash` is set, a sha256 digest of each file's
   * plaintext bytes is computed automatically and sent as `localHash`; the
   * server recomputes it on its end and rejects the upload on any mismatch,
   * so this doubles as a transport-integrity check.
   */
  async upload(
    omnicapsuleId: number,
    files: UploadFileInput[],
    options?: UploadOptions,
  ): Promise<FileVersion[]> {
    if (files.length === 0) {
      throw new Error('upload() requires at least one file.');
    }
    if (files.length > MAX_FILES_PER_UPLOAD) {
      throw new Error(
        `The Capsyra API accepts at most ${MAX_FILES_PER_UPLOAD} files per upload call.`,
      );
    }

    const form = new FormData();
    const localHashes: Array<string | undefined> = [];
    for (const file of files) {
      const buffer =
        typeof file.data === 'string' ? await readFile(file.data) : file.data;
      const hash =
        file.localHash ??
        (options?.skipLocalHash ? undefined : sha256Hex(buffer));
      localHashes.push(hash);
      form.append('files', new Blob([new Uint8Array(buffer)]), file.filename);
    }
    const definedHashes = localHashes.filter(
      (hash): hash is string => hash !== undefined,
    );
    if (definedHashes.length > 0 && definedHashes.length !== files.length) {
      throw new Error(
        'Either every file must have a localHash (explicit or auto-computed), or none — got a mix. ' +
          'Set `skipLocalHash: true` to omit hashes for all files.',
      );
    }
    for (const hash of definedHashes) form.append('localHashes', hash);
    if (options?.tags) {
      for (const tag of Tags.parseList(options.tags))
        form.append('tags', JSON.stringify(tag));
    }

    const query = new URLSearchParams();
    if (options?.localWrappedDEK)
      query.set('localWrappedDEK', options.localWrappedDEK);

    return this.http.requestJson<FileVersion[]>(
      'POST',
      `/omnicapsule/${omnicapsuleId}/upload`,
      {
        form,
        query,
      },
    );
  }

  /** Raw response shape: file versions grouped by `fileKey`. See also `listFlat`. */
  async list(
    omnicapsuleId: number,
    query?: ListQuery<FileListFilter>,
  ): Promise<FileVersionsByKey> {
    return this.http.requestJson<FileVersionsByKey>(
      'GET',
      `/omnicapsule/${omnicapsuleId}/files`,
      {
        query: buildListQuery(query),
      },
    );
  }

  /**
   * Flattened file listing with client-side filtering by exact key, tags, and
   * a created-date range — the backend's own filter engine only supports
   * substring/equality matches and has no range-comparison operators at all,
   * so `createdAfter`/`createdBefore` and exact tag matching are applied here
   * after fetching (optionally narrowed server-side first via `query`).
   */
  async listFlat(
    omnicapsuleId: number,
    options?: FileQueryOptions & {query?: ListQuery<FileListFilter>},
  ): Promise<FileVersion[]> {
    const serverQuery: ListQuery<FileListFilter> = {...options?.query};
    if (options?.key) {
      serverQuery.filter = {...serverQuery.filter, fileKey: options.key};
    }

    const grouped = await this.list(omnicapsuleId, serverQuery);
    let versions = Object.values(grouped).flat();

    if (options?.key) {
      versions = versions.filter(v => v.fileKey === options.key);
    }
    if (options?.tags && options.tags.length > 0) {
      const wanted = Tags.parseList(options.tags);
      versions = versions.filter(v =>
        wanted.every(w =>
          v.tags.some(t => (w.value ? Tags.equals(t, w) : t.key === w.key)),
        ),
      );
    }
    if (options?.createdAfter !== undefined) {
      const after = toMillis(options.createdAfter);
      versions = versions.filter(
        v => v.createdDate !== undefined && Date.parse(v.createdDate) >= after,
      );
    }
    if (options?.createdBefore !== undefined) {
      const before = toMillis(options.createdBefore);
      versions = versions.filter(
        v => v.createdDate !== undefined && Date.parse(v.createdDate) <= before,
      );
    }
    return versions;
  }

  /**
   * The API returns this as a `{fileKey: [version]}` map. In practice the
   * `versionId` path segment doesn't actually narrow the result server-side
   * (a confirmed backend quirk — every file version in the capsule comes
   * back, not just the requested one), so this searches the full map for
   * the matching `versionId` rather than assuming it's the only entry.
   */
  async get(
    omnicapsuleId: number,
    versionId: string,
  ): Promise<FileVersion | null> {
    const result = await this.http.getOrNull<FileVersionsByKey>(
      `/omnicapsule/${omnicapsuleId}/files/${versionId}`,
    );
    if (!result) return null;
    const match = Object.values(result)
      .flat()
      .find(v => v.versionId === versionId);
    return match ?? null;
  }

  /** Fully replaces the tag list. Use `addTags`/`removeTags` for additive/subtractive edits. */
  async updateTags(
    omnicapsuleId: number,
    versionId: string,
    tags: Array<FileTag | string>,
  ): Promise<FileVersion> {
    return this.http.requestJson<FileVersion>(
      'PUT',
      `/omnicapsule/${omnicapsuleId}/files/${versionId}`,
      {
        body: Tags.parseList(tags),
      },
    );
  }

  /** Adds tags without disturbing existing ones (the API itself only supports full replacement). */
  async addTags(
    omnicapsuleId: number,
    versionId: string,
    tags: Array<FileTag | string>,
  ): Promise<FileVersion> {
    const current = await this._requireVersion(omnicapsuleId, versionId);
    const additions = Tags.parseList(tags);
    const merged = [...current.tags];
    for (const tag of additions) {
      if (!merged.some(existing => Tags.equals(existing, tag)))
        merged.push(tag);
    }
    return this.updateTags(omnicapsuleId, versionId, merged);
  }

  /** Removes matching tags (label removals match by key only, ignoring value). */
  async removeTags(
    omnicapsuleId: number,
    versionId: string,
    tags: Array<FileTag | string>,
  ): Promise<FileVersion> {
    const current = await this._requireVersion(omnicapsuleId, versionId);
    const toRemove = Tags.parseList(tags);
    const remaining = current.tags.filter(
      existing =>
        !toRemove.some(r =>
          r.value ? Tags.equals(existing, r) : existing.key === r.key,
        ),
    );
    return this.updateTags(omnicapsuleId, versionId, remaining);
  }

  /**
   * Extends a file version's expiry. The new `expiresAt` must be strictly
   * later than both "now" and the file's current `expiresAt` — the API
   * rejects shortening or repeating the current value.
   *
   * `options.otpToken` is only checked for human (authorization_code)
   * sessions below ADMIN role; `client_credentials` (M2M) callers skip the
   * OTP check entirely regardless of this option.
   */
  async updateExpiry(
    omnicapsuleId: number,
    versionId: string,
    expiresAt: Date | number,
    options?: OtpOptions,
  ): Promise<FileVersion> {
    const expiresAtSeconds =
      expiresAt instanceof Date
        ? Math.floor(expiresAt.getTime() / 1000)
        : expiresAt;
    return this.http.requestJson<FileVersion>(
      'PUT',
      `/omnicapsule/${omnicapsuleId}/files/${versionId}/expiry`,
      {body: {expiresAt: expiresAtSeconds}, headers: otpHeaders(options)},
    );
  }

  /**
   * Soft-deletes the file version by setting its expiry to now.
   * `options.otpToken` is only checked for human sessions below ADMIN role —
   * `client_credentials` (M2M) callers skip the OTP check entirely.
   */
  async deprecate(
    omnicapsuleId: number,
    versionId: string,
    options?: OtpOptions,
  ): Promise<MessageResult> {
    return this.http.requestJson<MessageResult>(
      'DELETE',
      `/omnicapsule/${omnicapsuleId}/files/${versionId}/deprecate`,
      {headers: otpHeaders(options)},
    );
  }

  async trace(
    omnicapsuleId: number,
    versionId: string,
    query?: ListQuery<FileTraceFilter>,
  ): Promise<FileTraceEvent[]> {
    return this.http.requestJson<FileTraceEvent[]>(
      'GET',
      `/omnicapsule/${omnicapsuleId}/files/${versionId}/trace`,
      {query: buildListQuery(query)},
    );
  }

  /**
   * Creates (or reuses an existing in-flight) download request for this file
   * version. `result.url` is root-relative (e.g. `/d/123`) — pass
   * `result.request.id` to `download()` rather than joining it yourself.
   *
   * `options.otpToken` is only checked for human sessions below ADMIN role,
   * on a private capsule.
   */
  async requestDownload(
    omnicapsuleId: number,
    versionId: string,
    options?: OtpOptions,
  ): Promise<DownloadRequestResult> {
    return this.http.requestJson<DownloadRequestResult>(
      'GET',
      `/omnicapsule/${omnicapsuleId}/files/${versionId}/download`,
      {headers: otpHeaders(options)},
    );
  }

  /**
   * Streams the decrypted bytes for a `ready` download request. Fails if the
   * request isn't `ready` yet.
   *
   * `options.otpToken` is accepted but not sent: the API checks the code in
   * `requestDownload()`.
   */
  async download(
    requestId: number,
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    options?: OtpOptions,
  ): Promise<DownloadedFile> {
    return this.http.requestBinary(`/d/${requestId}`, {root: true});
  }

  /**
   * Convenience wrapper: requests a download, polls until it's `ready`
   * (or throws on `failed`/`expired`/timeout), then downloads the bytes.
   * `options.otpToken` is used as in `requestDownload()`; calling this again
   * after a timeout needs a new code.
   */
  async downloadFile(
    omnicapsuleId: number,
    versionId: string,
    options?: OtpOptions & {pollIntervalMs?: number; timeoutMs?: number},
  ): Promise<DownloadedFile> {
    const {request} = await this.requestDownload(
      omnicapsuleId,
      versionId,
      options,
    );
    const ready = await this._waitUntilReady(request, options);
    return this.download(ready.id);
  }

  private async _requireVersion(
    omnicapsuleId: number,
    versionId: string,
  ): Promise<FileVersion> {
    const current = await this.get(omnicapsuleId, versionId);
    if (!current) {
      throw new Error(
        `File version "${versionId}" not found on OmniCapsule ${omnicapsuleId}.`,
      );
    }
    return current;
  }

  private async _waitUntilReady(
    request: DownloadRequest,
    options?: {pollIntervalMs?: number; timeoutMs?: number},
  ): Promise<DownloadRequest> {
    const pollIntervalMs = options?.pollIntervalMs ?? 1000;
    const timeoutMs = options?.timeoutMs ?? 60_000;
    const deadline = Date.now() + timeoutMs;

    let current = request;
    while (current.state !== 'ready') {
      if (current.state === 'failed' || current.state === 'expired') {
        throw new Error(
          `Download request ${current.id} entered state "${current.state}".`,
        );
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `Timed out waiting for download request ${current.id} to become ready (last state: "${current.state}").`,
        );
      }
      await sleep(pollIntervalMs);
      const refreshed = await this.downloadRequests.get(current.id);
      if (!refreshed) {
        throw new Error(
          `Download request ${current.id} disappeared while polling.`,
        );
      }
      current = refreshed;
    }
    return current;
  }
}
