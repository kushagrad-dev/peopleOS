import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

// Optional locally provisioned breach corpus. No credential leaves the API.
const denied = new Set(process.env.PASSWORD_DIGEST_FILE
  ? readFileSync(process.env.PASSWORD_DIGEST_FILE,'utf8').trim().toLowerCase().split(/\s+/) : []);
if ([...denied].some(entry => !/^[0-9a-f]{64}$/.test(entry))) throw new Error('Invalid password denylist');

export function checkPassword(value: string) {
  if (Array.from(value.trim()).length < 12 || Buffer.byteLength(value)>72)
    throw new BadRequestException('Use at least 12 characters and at most 72 UTF-8 bytes.');
  const normalized=value.toLowerCase().replace(/[^a-z0-9]/g,'');
  if (/^(password|welcome|letmein|peopleos|qwerty|admin|iloveyou|changeme|abc123|1234567890)[0-9]*$/.test(normalized)
    || /^(.{1,6})\1+$/su.test(value) || new Set(value).size<5 ||
    denied.has(createHash('sha256').update(value).digest('hex')))
    throw new BadRequestException('Choose a less common password or use a longer passphrase.');
}
export const idleCutoff = () => new Date(Date.now()-30*60000);
export function needsEnrollment(user:{role:string;otpEnabled?:boolean;tenant?:{privilegedMfa:boolean}}) {
  return Boolean(user.tenant?.privilegedMfa && !user.otpEnabled && ['OWNER','ADMIN','HR_MANAGER'].includes(user.role));
}
