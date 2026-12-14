import {UserBasic} from './common';

export type DownloadRequestState =
  | 'created'
  | 'processing'
  | 'ready'
  | 'failed'
  | 'downloaded'
  | 'expired'
  | 'completed';

export interface DownloadRequest {
  id: number;
  versionId?: string;
  omniCapsuleId?: number;
  state: DownloadRequestState;
  completionDate?: string;
  downloadDate?: string;
  expirationDate?: string;
  /** When the caller's 2FA code was checked. Unset when none was needed. */
  otpVerifiedDate?: string;
  creator?: UserBasic;
  modifiedBy?: UserBasic;
  createdDate?: string;
  modifiedDate?: string;
}

/** Response of `GET /omnicapsule/{id}/files/{versionId}/download`. */
export interface DownloadRequestResult {
  request: DownloadRequest;
  /** Root-relative path (e.g. `/d/123`) — resolve against the API host root, not the `/api` base. */
  url: string;
}

export interface DownloadRequestFilter {
  id?: number;
  versionId?: string;
  omniCapsuleId?: number;
  state?: DownloadRequestState;
  'creator.id'?: number;
  createdDate?: string;
}

export interface DownloadedFile {
  filename?: string;
  contentType?: string;
  data: Buffer;
}
