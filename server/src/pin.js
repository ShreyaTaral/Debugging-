// Recovery PIN hashing (participants.recovery_pin_hash).
// Format: scrypt$<salt-hex>$<hash-hex> — self-contained, no pgcrypto needed
// because the gateway owns all participant reads/writes.
import { randomBytes, scryptSync, timingSafeEqual } from 'crypto';

export function isValidPin(pin) {
  return typeof pin === 'string' && /^\d{4,8}$/.test(pin.trim());
}

export function hashPin(pin) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(String(pin).trim(), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

/** No stored PIN -> nothing to verify (returns true). Wrong/absent PIN -> false. */
export function verifyPin(pin, stored) {
  if (!stored) return true;
  const parts = String(stored).split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expected] = parts;
  let candidate;
  try {
    candidate = scryptSync(String(pin ?? '').trim(), salt, 64);
  } catch {
    return false;
  }
  const exp = Buffer.from(expected, 'hex');
  return candidate.length === exp.length && timingSafeEqual(candidate, exp);
}

export function isPinSet(stored) {
  return !!stored;
}
