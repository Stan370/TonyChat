// Secure password hashing & verification using Node.js built-in scrypt (zero native dependencies).
// Format: scrypt$<saltHex>$<derivedKeyHex>
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const SCRYPT_KEYLEN = 64;
const SCRYPT_OPTIONS = { N: 16384, r: 8, p: 1 } as const;
const SALT_BYTES = 16;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;

export function normalizeEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function validateEmail(raw: unknown): { ok: true; email: string } | { ok: false; message: string } {
  const email = normalizeEmail(raw);
  if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
    return { ok: false, message: "Please enter a valid email address." };
  }
  return { ok: true, email };
}

export function validatePassword(raw: unknown): { ok: true; password: string } | { ok: false; message: string } {
  if (typeof raw !== "string" || raw.length < MIN_PASSWORD_LENGTH) {
    return { ok: false, message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` };
  }
  if (raw.length > MAX_PASSWORD_LENGTH) {
    return { ok: false, message: `Password must be at most ${MAX_PASSWORD_LENGTH} characters.` };
  }
  return { ok: true, password: raw };
}

export function validateDisplayName(raw: unknown, fallbackEmail?: string): { ok: true; name: string } | { ok: false; message: string } {
  const trimmed = typeof raw === "string" ? raw.trim() : "";
  if (trimmed) {
    return { ok: true, name: trimmed.slice(0, 80) };
  }
  if (fallbackEmail) {
    const prefix = fallbackEmail.split("@")[0]?.trim();
    if (prefix) return { ok: true, name: prefix.slice(0, 80) };
  }
  return { ok: false, message: "Please enter a display name." };
}

function deriveKey(password: string, saltHex: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, saltHex, SCRYPT_KEYLEN, SCRYPT_OPTIONS, (err, derived) => {
      if (err) reject(err);
      else resolve(derived);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const saltHex = randomBytes(SALT_BYTES).toString("hex");
  const derived = await deriveKey(password, saltHex);
  return `scrypt$${saltHex}$${derived.toString("hex")}`;
}

export async function verifyPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  if (!password || !storedHash) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, saltHex, expectedHex] = parts;
  if (!saltHex || !expectedHex || expectedHex.length !== SCRYPT_KEYLEN * 2) return false;

  try {
    const expected = Buffer.from(expectedHex, "hex");
    if (expected.length !== SCRYPT_KEYLEN) return false;
    const derived = await deriveKey(password, saltHex);
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}
