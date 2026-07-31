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

export interface CapsulePolicy {
  /** Capsule-level policies — each must resolve to a Policy with `forReplica: false`. */
  policies?: PolicyReference[];
  /** Storage replicas — each must resolve to a Policy with `forReplica: true`. */
  replicas?: CapsuleReplica[];
  region: Region;
  /** Default TTL (in seconds) applied to new file versions uploaded to this capsule. */
  ttl?: number;
}

export interface OmniCapsule {
  id?: number;
  uid?: string;
  name?: string;
  description?: string;
  /** On-chain token id — `null` until async blockchain registration completes. */
  capsuleId: number | null;
  externalReference?: string;
  owner: AccountBasic;
  managedBy?: AccountBasic | null;
  pendingManagedBy?: AccountBasic | null;
  pendingManagedByOwnerInitiated?: boolean | null;
  type: OmniCapsuleType;
  private: boolean;
  isClosed: boolean;
  doNotBill: boolean;
  policy: CapsulePolicy;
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
  name?: string;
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

export interface UpdateOmniCapsuleInput {
  name?: string;
  description?: string;
  externalReference?: string;
}

export interface OmniCapsuleFilter {
  id?: number;
  uid?: string;
  name?: string;
  description?: string;
  capsuleId?: number;
  externalReference?: string;
  region?: Region;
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
