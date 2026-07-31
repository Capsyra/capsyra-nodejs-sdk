export type PayoutProfile = 'linear' | 'one_off' | 'one_off_plus_linear';

export interface Policy {
  id: number;
  name: string;
  description?: string;
  code?: string;
  /** `false` = capsule-level policy, `true` = replica-level policy. */
  forReplica: boolean;
  payoutProfile: PayoutProfile;
}

/** Reference a Policy by either its id or its unique name. */
export type PolicyReference = {id: number} | {name: string};
