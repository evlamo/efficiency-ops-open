/** 20 characters from a 32 letter alphabet: 100 random bits. Works without HTTPS too. */
export function randomId(): string {
  const letters = "0123456789abcdefghjkmnpqrstvwxyz";
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  return Array.from(bytes, (byte) => letters[byte % 32]).join("");
}
