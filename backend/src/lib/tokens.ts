import crypto from 'node:crypto';
export const randomToken = () => crypto.randomBytes(48).toString('base64url');
/** Only hashes of refresh and reset tokens are stored. */
export const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');
