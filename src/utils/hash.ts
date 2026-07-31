import {createHash} from 'node:crypto';

/** sha256 hex digest — the format the upload endpoint expects for `localHash`. */
export function sha256Hex(data: Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}
