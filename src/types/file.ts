import {UserBasic} from './common';

export interface FileTag {
  key: string;
  value: string;
  color?: string;
}

export interface FileVersion {
  /** 31-char hex string (keccak256-derived) — not base64, despite what swagger.json says. */
  versionId: string;
  /** Ciphertext size in bytes. */
  size: string;
  /** Unix seconds. */
  expiresAt?: string;
  wrappedDEK_Hash?: string;
  /** sha512 of the ciphertext. */
  cipherHash?: string;
  /** sha512 of the envelope header. */
  envelopeHash?: string;
  /** The original (sanitized) filename — files are grouped/versioned by this key. */
  fileKey: string;
  /** sha256 (or sha512) hex digest of the original plaintext file, as supplied on upload. */
  localHash?: string;
  tags: FileTag[];
  omnicapsuleId: number;
  hubId: number | null;
  creator?: UserBasic;
  modifiedBy?: UserBasic;
  createdDate?: string;
  modifiedDate?: string;
  /**
   * Whether you can download it now: false without download access, once expired,
   * or while unpaid unless you are a Capsyra admin. A DPP passport is never held
   * back for payment. Only set by `files.list()`, `listFlat()` and `get()`.
   */
  downloadAvailable?: boolean;
}

/** Response body of `GET /omnicapsule/{id}/files` — file versions grouped by fileKey. */
export type FileVersionsByKey = Record<string, FileVersion[]>;

export interface FileListFilter {
  versionId?: string;
  /** Substring match server-side; combine with the SDK's client-side exact-match filtering. */
  fileKey?: string;
  size?: number;
  expiresAt?: number;
  wrappedDEK_Hash?: string;
  cipherHash?: string;
  envelopeHash?: string;
  hubId?: number;
  localHash?: string;
  'creator.id'?: number;
  'creator.name'?: string;
  createdDate?: string;
  modifiedDate?: string;
}

/**
 * Client-side refinement applied on top of (or instead of) server-side filtering,
 * since the backend has no range-comparison or structured-tag query support.
 */
export interface FileQueryOptions {
  /** Exact match against `fileKey`. */
  key?: string;
  /**
   * Match files that carry ALL of these tags. Accepts `Tag` objects or shorthand
   * strings (`"draft"` for a label, `"env:prod"` for a key:value pair) — see `Tags.parse`.
   */
  tags?: Array<FileTag | string>;
  /** Only include file versions created on/after this time (`number` = Unix milliseconds). */
  createdAfter?: Date | number;
  /** Only include file versions created on/before this time (`number` = Unix milliseconds). */
  createdBefore?: Date | number;
}

export type FileTraceType =
  | 'CREATED'
  | 'DISTRIBUTED_NODE'
  | 'ENCRYPTED'
  | 'DOWNLOAD_HUB'
  | 'DOWNLOAD_CLIENT'
  | 'MODIFIED'
  | 'DELETED'
  | 'VERIFIED';

export interface FileTraceEvent {
  id: number;
  versionId: string;
  executionDate: string;
  type: FileTraceType;
  executionStatus: 'SUCCESS' | 'FAILED';
  info: string;
  executor: UserBasic;
  creator: UserBasic;
  createdDate: string;
}

export interface FileTraceFilter {
  type?: FileTraceType;
  executionStatus?: 'SUCCESS' | 'FAILED';
}

/** One file to upload — supply raw bytes directly, or a path to read them from. */
export interface UploadFileInput {
  filename: string;
  data: Buffer | string;
  /**
   * sha256 (64 hex chars) or sha512 (128 hex chars) digest of `data`. Computed
   * automatically from the plaintext bytes when omitted — the server verifies
   * it against the bytes it received and rejects the upload on any mismatch.
   */
  localHash?: string;
}

export interface UploadOptions {
  /** Applied to every file in this upload call (the API has no per-file tags). */
  tags?: Array<FileTag | string>;
  /** Skip automatic local-hash computation for files that didn't specify one. */
  skipLocalHash?: boolean;
  /** Opaque client-wrapped DEK, stored verbatim for later reconciliation — see README. */
  localWrappedDEK?: string;
}
