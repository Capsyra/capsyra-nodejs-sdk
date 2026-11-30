import {AccountBasic, Region, UserBasic} from './common';
import {PolicyReference} from './policy';
import {FileVersion} from './file';

export enum OmniCapsuleType {
  DIGITAL = 0,
  PHYSICAL = 1,
}

export interface CapsuleReplica {
  order?: number;
  name?: string;
  policy: PolicyReference;
}

/**
 * An ISO 8601 period of 1 to 999 whole years or months, e.g. `"P10Y"` or
 * `"P18M"`. The type rules out other units and shapes ("10Y", "P10D"); the API
 * answers 400 to what it can't (a count of 0, over 999, or not whole).
 */
export type Retention = `P${number}${'Y' | 'M'}`;

/** A capsule's policy as sent on create. */
export interface CapsulePolicy {
  /** Capsule-level policies — each must resolve to a Policy with `forReplica: false`. */
  policies?: PolicyReference[];
  /** Storage replicas — each must resolve to a Policy with `forReplica: true`. */
  replicas?: CapsuleReplica[];
  region: Region;
  /**
   * How long new file versions uploaded to this capsule are kept. A capsule
   * created with neither `retention` nor `ttl` gets `"P5Y"`. When both are
   * sent, `retention` wins and `ttl` is ignored.
   */
  retention?: Retention;
  /**
   * `retention` in seconds. Only accepted in whole months of 2,628,000 s (1/12
   * of 365 days, so a year is 31,536,000 s), at most 999 months or 999 years;
   * anything else answers 400. Ignored when `retention` is sent. Prefer
   * `retention`.
   */
  ttl?: number;
}

/** A capsule's policy as the API returns it: `retention` and `ttl` are always set. */
export interface OmniCapsulePolicy extends CapsulePolicy {
  retention: Retention;
  ttl: number;
}

export interface OmniCapsule {
  id?: number;
  uid?: string;
  name?: string;
  /** `null` once cleared with `update()`, or when it was never set. */
  description?: string | null;
  /** On-chain token id — `null` until async blockchain registration completes. */
  capsuleId: number | null;
  /** `null` once cleared with `update()`, or when it was never set. */
  externalReference?: string | null;
  owner: AccountBasic;
  managedBy?: AccountBasic | null;
  pendingManagedBy?: AccountBasic | null;
  pendingManagedByOwnerInitiated?: boolean | null;
  type: OmniCapsuleType;
  private: boolean;
  isClosed: boolean;
  doNotBill: boolean;
  policy: OmniCapsulePolicy;
  /** Only populated by resource methods that explicitly say so — not by `get()`. */
  files?: Record<string, FileVersion[]>;
  creator?: UserBasic;
  modifiedBy?: UserBasic;
  createdDate?: string;
  modifiedDate?: string;
  fundedSyraBalance?: string;
  reservedSyraBalance?: string;
  claimedSyraBalance?: string;
  access?: OmniCapsuleAccess;
}

export interface OmniCapsuleAccess {
  create: boolean;
  view: boolean;
  viewBalance: boolean;
  edit: boolean;
  editAccess: boolean;
  upload: boolean;
  download: boolean;
  extend: boolean;
  deprecate: boolean;
  deprecateFull: boolean;
  closeOpen: boolean;
}

export interface CreateOmniCapsuleInput {
  /** Required. An empty or blank name answers 400. */
  name: string;
  description?: string;
  externalReference?: string;
  /**
   * Create the capsule under a different (managed) account. Requires an active
   * `account_can_manage` relationship from the caller's account to this one.
   */
  ownerAccountId?: number;
  type?: OmniCapsuleType;
  private?: boolean;
  /** Only honored for ADMIN/SUPERADMIN callers — silently forced to `false` otherwise. */
  doNotBill?: boolean;
  /**
   * Required. Must contain at least one replica. A single replica is silently
   * duplicated server-side into two (order 0 and 1) — this is backend behavior,
   * not an SDK quirk.
   */
  policy: CapsulePolicy;
}

/**
 * The fields to change with `omniCapsules.update()`. A field left out (or
 * `undefined`) keeps its stored value. These are the only fields a caller below
 * ADMIN may send, so `update()` sends only these, even when given a whole
 * `OmniCapsule`.
 */
export interface UpdateOmniCapsuleInput {
  /** Can't be emptied: an empty or blank name answers 400. */
  name?: string;
  /** `null` clears it. */
  description?: string | null;
  /** `null` clears it. */
  externalReference?: string | null;
}

export interface OmniCapsuleFilter {
  id?: number;
  uid?: string;
  name?: string;
  description?: string;
  capsuleId?: number;
  externalReference?: string;
  region?: Region;
  /** ISO 8601 period, e.g. `"P10Y"`. */
  retention?: string;
  /** In seconds. */
  ttl?: number;
  isClosed?: boolean;
  doNotBill?: boolean;
  type?: OmniCapsuleType;
  private?: boolean;
  'owner.id'?: number;
  'owner.companyName'?: string;
  'owner.digitalAddress'?: string;
  'owner.countryCode'?: string;
  'owner.vatNumber'?: string;
  'managedBy.id'?: number;
  'creator.id'?: number;
  'creator.name'?: string;
  createdDate?: string;
  modifiedDate?: string;
}
