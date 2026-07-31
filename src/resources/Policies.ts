import {HttpClient} from '../http/HttpClient';
import {Policy} from '../types/policy';

/**
 * Policies are account/environment-specific configuration data, not something
 * the SDK invents — use these to discover valid `id`/`name` values to
 * reference from `CreateOmniCapsuleInput.policy`.
 */
export class PoliciesResource {
  constructor(private readonly http: HttpClient) {}

  async list(): Promise<Policy[]> {
    return this.http.requestJson<Policy[]>('GET', '/policy');
  }

  async get(id: number): Promise<Policy | null> {
    return this.http.getOrNull<Policy>(`/policy/${id}`);
  }
}
