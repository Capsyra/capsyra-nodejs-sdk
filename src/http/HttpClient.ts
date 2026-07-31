import {AuthManager} from '../auth/AuthManager';
import {CapsyraApiError} from './errors';
import {DownloadedFile} from '../types/downloadRequest';

export interface RequestOptions {
  query?: URLSearchParams;
  body?: unknown;
  form?: FormData;
  headers?: Record<string, string>;
  /** Resolve `path` against the API host root instead of the `/api` base. */
  root?: boolean;
}

/**
 * Thin fetch wrapper: resolves URLs against the configured API host, attaches
 * the bearer token, serializes JSON/form bodies, and normalizes error handling.
 */
export class HttpClient {
  private readonly rootUrl: string;
  private readonly apiUrl: string;

  constructor(
    baseUrl: string,
    private readonly authManager: AuthManager,
  ) {
    this.rootUrl = baseUrl.replace(/\/+$/, '');
    this.apiUrl = `${this.rootUrl}/api`;
  }

  private resolveUrl(path: string, options?: RequestOptions): URL {
    const base = options?.root ? this.rootUrl : this.apiUrl;
    const url = new URL(`${base}${path.startsWith('/') ? path : `/${path}`}`);
    if (options?.query) {
      for (const [key, value] of options.query) {
        url.searchParams.set(key, value);
      }
    }
    return url;
  }

  private async authHeader(): Promise<Record<string, string>> {
    const token = await this.authManager.getAccessToken();
    return {Authorization: `Bearer ${token}`};
  }

  private async parseErrorBody(response: Response): Promise<unknown> {
    const text = await response.text();
    if (!text) return undefined;
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  private async throwForStatus(response: Response): Promise<never> {
    const body = await this.parseErrorBody(response);
    const messageFromBody =
      body && typeof body === 'object' && 'message' in body
        ? String((body as {message: unknown}).message)
        : undefined;
    const codeFromBody =
      body && typeof body === 'object' && 'code' in body
        ? String((body as {code: unknown}).code)
        : undefined;
    const objectFromBody =
      body && typeof body === 'object' && 'object' in body
        ? (body as {object: unknown}).object
        : undefined;
    throw new CapsyraApiError(
      response.status,
      messageFromBody ??
        `Capsyra API request failed with status ${response.status}`,
      {code: codeFromBody, object: objectFromBody, body},
    );
  }

  async requestJson<T>(
    method: string,
    path: string,
    options?: RequestOptions,
  ): Promise<T> {
    const url = this.resolveUrl(path, options);
    const headers: Record<string, string> = {
      ...(await this.authHeader()),
      ...options?.headers,
    };
    let body: BodyInit | undefined;
    if (options?.form) {
      body = options.form;
    } else if (options?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }
    const response = await fetch(url, {method, headers, body});
    if (!response.ok) {
      await this.throwForStatus(response);
    }
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** Same as `requestJson`, but a 404 with the backend's "not found" body resolves to `null`. */
  async getOrNull<T>(
    path: string,
    options?: RequestOptions,
  ): Promise<T | null> {
    try {
      return await this.requestJson<T>('GET', path, options);
    } catch (err) {
      if (err instanceof CapsyraApiError && err.status === 404) {
        return null;
      }
      throw err;
    }
  }

  async requestBinary(
    path: string,
    options?: RequestOptions,
  ): Promise<DownloadedFile> {
    const url = this.resolveUrl(path, options);
    const headers: Record<string, string> = {
      ...(await this.authHeader()),
      ...options?.headers,
    };
    const response = await fetch(url, {method: 'GET', headers});
    if (!response.ok) {
      await this.throwForStatus(response);
    }
    const arrayBuffer = await response.arrayBuffer();
    const contentDisposition =
      response.headers.get('content-disposition') ?? undefined;
    const filename = contentDisposition
      ? extractFilename(contentDisposition)
      : undefined;
    return {
      data: Buffer.from(arrayBuffer),
      contentType: response.headers.get('content-type') ?? undefined,
      filename,
    };
  }
}

function extractFilename(contentDisposition: string): string | undefined {
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(
    contentDisposition,
  );
  return match ? decodeURIComponent(match[1]) : undefined;
}
