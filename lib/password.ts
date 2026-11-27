import { randomInt } from 'crypto';

// Unambiguous character sets (omits 0/O, 1/l/I) for human-readable temporary passwords
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const ALL_CHARS = UPPER + LOWER + DIGITS;

/**
 * Generates a cryptographically strong temporary password using Node CSPRNG (`crypto.randomInt`).
 * Guarantees at least 2 uppercase, 2 lowercase, and 2 numeric characters, then shuffles uniformly.
 */
export function generateSecureTempPassword(length: number = 12): string {
  const targetLen = Math.max(10, Math.min(length, 64));
  const chars: string[] = [
    UPPER[randomInt(UPPER.length)],
    UPPER[randomInt(UPPER.length)],
    LOWER[randomInt(LOWER.length)],
    LOWER[randomInt(LOWER.length)],
    DIGITS[randomInt(DIGITS.length)],
    DIGITS[randomInt(DIGITS.length)],
  ];

  while (chars.length < targetLen) {
    chars.push(ALL_CHARS[randomInt(ALL_CHARS.length)]);
  }

  // Fisher-Yates unbiased shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }

  return chars.join('');
}
