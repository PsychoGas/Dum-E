import { randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function loadOrCreateInternalToken(dataDir) {
  const tokenFile = path.join(dataDir, '.internal-token');
  try {
    return readFileSync(tokenFile, 'utf8').trim();
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
    mkdirSync(dataDir, { recursive: true });
    const token = randomBytes(32).toString('hex');
    writeFileSync(tokenFile, `${token}\n`, { mode: 0o600, flag: 'wx' });
    return token;
  }
}

export function secretMatches(actual, expected) {
  if (!actual || !expected) return false;
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}
