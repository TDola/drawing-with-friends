// Pure helpers for room codes and host-key comparison (R3, R4).
import { randomInt, timingSafeEqual } from 'node:crypto';

/**
 * Unambiguous alphabet: no `0`, `O`, `1`, `I` (easy to confuse when typed
 * or read aloud). 32 characters = 5 bits per code character.
 */
export const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ' as const;

const MIN_LEN = 1;
const MAX_LEN = 64;

/**
 * Generate a random code of `len` characters from {@link CODE_ALPHABET}.
 * Cryptographically random (node:crypto), each position independent.
 * @throws TypeError if len is not an integer in [1, 64].
 */
export function generateCode(len: number): string {
  if (!Number.isInteger(len) || len < MIN_LEN || len > MAX_LEN) {
    throw new TypeError(
      `generateCode: len must be an integer between ${MIN_LEN} and ${MAX_LEN}, got ${String(len)}`,
    );
  }
  let out = '';
  for (let i = 0; i < len; i += 1) {
    out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return out;
}

/**
 * Constant-time string comparison for secrets (host keys).
 * Length-safe: unequal lengths return false without throwing, and a
 * dummy comparison absorbs the length-branch timing difference.
 */
export function compareSecret(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  if (ab.length !== bb.length) {
    // Same-length dummy comparison so the two paths take comparable time.
    timingSafeEqual(ab, ab);
    return false;
  }
  return timingSafeEqual(ab, bb);
}
