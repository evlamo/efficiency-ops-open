/* Password hashes with scrypt, at the strength OWASP recommends (N 2^15, r 8, p 3). */
import { randomBytes, type ScryptOptions, scrypt, timingSafeEqual } from "node:crypto";

const COST = 2 ** 15;
const KEY_LENGTH = 32;
const OPTIONS: ScryptOptions = { N: COST, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) =>
    scrypt(password.normalize("NFKC"), salt, KEY_LENGTH, OPTIONS, (error, key) =>
      error ? reject(error) : resolve(key),
    ),
  );
}

/** "scrypt-15-8-3$salt$key". The first part names the settings, in case they change one day. */
const NAME = "scrypt-15-8-3";

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derive(password, salt);
  return [NAME, salt.toString("base64"), key.toString("base64")].join("$");
}

export async function isPassword(password: string, hash: string): Promise<boolean> {
  const [name, salt = "", key = ""] = hash.split("$");
  if (name !== NAME) throw new Error(`Unknown kind of password hash "${name}"`);
  return timingSafeEqual(
    await derive(password, Buffer.from(salt, "base64")),
    Buffer.from(key, "base64"),
  );
}
