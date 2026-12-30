/**
 * Browser-safe SHA-256 digests through Web Crypto.
 *
 * Use these to publish a stable, non-reversible identity for a value that a
 * consumer already knows, such as a client session id. They are not a password
 * hash: a low-entropy input can be guessed from its digest.
 *
 * @module
 */

/**
 * Lowercase hex SHA-256 of the UTF-8 bytes of `value`.
 *
 * Requires `globalThis.crypto.subtle`: Node.js 19 or later, Bun, and browsers on
 * a secure origin. Rejects when Web Crypto is unavailable.
 */
export async function sha256Hex(value: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) throw new Error("SHA-256 requires Web Crypto (globalThis.crypto.subtle)");
  const digest = await subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}
