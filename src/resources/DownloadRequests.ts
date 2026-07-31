import {HttpClient} from '../http/HttpClient';
import {buildListQuery} from '../http/query';
import {ListQuery} from '../types/common';
import {DownloadRequest, DownloadRequestFilter} from '../types/downloadRequest';

/**
 * Read-only: the API has no `POST /downloadrequest` endpoint. A download
 * request is only ever created (or reused) as a side effect of calling
 * `files.requestDownload()` / `files.downloadFile()`.
 */
export class DownloadRequestsResource {
  constructor(private readonly http: HttpClient) {}

  /** Non-admin callers only ever see download requests they personally created. */
  async list(
    query?: ListQuery<DownloadRequestFilter>,
  ): Promise<DownloadRequest[]> {
    return this.http.requestJson<DownloadRequest[]>('GET', '/downloadrequest', {
      query: buildListQuery(query),
    });
  }

  /** Returns `null` if not found, or if it belongs to a different (non-admin) user. */
  async get(id: number): Promise<DownloadRequest | null> {
    return this.http.getOrNull<DownloadRequest>(`/downloadrequest/${id}`);
  }
}
