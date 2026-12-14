/**
 * Region is a bitmask — combine values with bitwise OR to express multiple regions.
 * Mirrors capsyra_backend/src/objects (and capsyra_node/src/Region.ts) exactly.
 */
export enum Region {
  NoRestriction = 0,
  EU_BE = 1,
  EU_BG = 2,
  EU_CZ = 4,
  EU_DK = 8,
  EU_DE = 16,
  EU_EE = 32,
  EU_IE = 64,
  EU_EL = 128,
  EU_ES = 256,
  EU_FR = 512,
  EU_HR = 1024,
  EU_IT = 2048,
  EU_CY = 4096,
  EU_LV = 8192,
  EU_LT = 16384,
  EU_LU = 32768,
  EU_HU = 65536,
  EU_MT = 131072,
  EU_NL = 262144,
  EU_AT = 524288,
  EU_PL = 1048576,
  EU_PT = 2097152,
  EU_RO = 4194304,
  EU_SI = 8388608,
  EU_SK = 16777216,
  EU_FI = 33554432,
  EU_SE = 67108864,
}

export interface UserBasic {
  id: number;
  name: string;
}

export interface AccountBasic {
  id: number;
  companyName?: string;
  digitalAddress?: string;
  countryCode?: string;
  vatNumber?: string;
  canManage?: boolean;
}

/**
 * The backend's generic filter engine only supports equality (for numeric/id-like
 * fields) or case-insensitive substring matching (everything else) — there is no
 * `>`/`<`/range operator support server-side. Unknown keys are silently dropped.
 */
export type Filter<T> = Partial<Record<keyof T, unknown>>;

export interface Page {
  limit: number;
  offset: number;
}

export interface ListQuery<TFilter = Record<string, unknown>> {
  filter?: Filter<TFilter>;
  /** Field name(s) to sort by. Prefix a field with `-` for descending order. */
  orderBy?: string | string[];
  page?: Page;
  /** Postgres full-text prefix search across the whole row. */
  fulltext?: string;
}

export interface CountResult {
  count: number;
}

/** Generic `{ message: string }` response shape used by several mutation endpoints. */
export interface MessageResult {
  message: string;
}

/**
 * A handful of endpoints require a `X-OTP-Token` header for non-admin,
 * human (authorization_code) sessions — the SDK never generates this token
 * itself, it must come from the user's authenticator app.
 *
 * `client_credentials` (M2M) callers are treated differently per endpoint:
 * - `files.updateExpiry`, `files.deprecate`, `omniCapsules.deprecate`: OTP is
 *   skipped entirely for M2M callers — this option has no effect for them.
 * - `files.requestDownload`, `files.downloadFile`: the same. Nobody needs an
 *   OTP for a public capsule, or for a DPP passport in a private one; every
 *   other file in a private DPP capsule does need it.
 * - `users.oauthClients.create`/`delete`: M2M callers are hard-blocked (403)
 *   regardless of this option — provisioning new credentials is restricted
 *   to interactive, 2FA-verified user sessions.
 */
export interface OtpOptions {
  otpToken?: string;
}
