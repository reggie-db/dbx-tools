/**
 * Listener access policy for local proxies and gateways.
 *
 * A direct loopback peer may be allowed without a token; every other peer must
 * present the configured bearer token. Comparison is constant-time over
 * SHA-256 digests so token length does not leak.
 *
 * @module
 */

import { createHash, timingSafeEqual } from "node:crypto";
import { ipInCidr } from "@dbx-tools/shared-core";

/** Access policy for a listener. */
export interface ListenerAccessOptions {
  /** Allow a direct loopback socket peer without a bearer token. */
  readonly allowLoopback: boolean;
  /** Bearer token required for every other peer. */
  readonly bearerToken?: string | undefined;
}

/** The request facts the policy reads. */
export interface ListenerPeer {
  /** Socket peer address. */
  readonly remoteAddress?: string | undefined;
  /** Raw `authorization` header value. */
  readonly authorization?: string | null | undefined;
}

/** Build a predicate that admits loopback peers or a matching bearer token. */
export function listenerAccess(options: ListenerAccessOptions): (peer: ListenerPeer) => boolean {
  const expected = options.bearerToken ? digest(options.bearerToken) : undefined;
  return (peer) => {
    if (options.allowLoopback && isLoopbackPeer(peer.remoteAddress)) return true;
    if (!expected) return false;
    const match = /^Bearer\s+(.+)$/i.exec(peer.authorization ?? "");
    return Boolean(match) && timingSafeEqual(digest(match![1]!), expected);
  };
}

/** Whether a socket peer address is IPv4 or IPv6 loopback. */
export function isLoopbackPeer(address: string | undefined): boolean {
  if (!address) return false;
  const normalized = address.trim().replace(/^::ffff:/, "");
  return ipInCidr(normalized, "127.0.0.0/8") || ipInCidr(normalized, "::1/128");
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}
