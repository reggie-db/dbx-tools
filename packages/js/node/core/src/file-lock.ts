/**
 * Cross-process mutual exclusion through loqkit.
 *
 * Serializes concurrent *processes* (two `bun run demo` shells, a CLI beside a
 * server) on the same key. For in-process / worker-thread exclusion use
 * {@link withProcessLock} from `./process-lock.ts` instead.
 *
 * Loqkit owns acquisition, heartbeats, stale recovery, and release. This module
 * owns only the settings every dbx-tools process must agree on.
 *
 * @module
 */

import { withLock, type LockOptions } from "loqkit";

/** Wait policy and location for a cross-process lock. */
export interface FileLockOptions extends Pick<LockOptions, "lockDirectory"> {
  /** Milliseconds to wait before throwing. Omit to wait indefinitely; `0` tries once. */
  readonly timeout?: number;
  /**
   * Check-lock-check guard: runs before waiting and again once the lock is held.
   * `fn` runs only when both return `true`; otherwise the call resolves `undefined`.
   */
  readonly predicate?: () => boolean | PromiseLike<boolean>;
}

/**
 * Run `fn` while holding a cross-process lock named by `key`.
 *
 * `key` is any value with a stable structure. Waits indefinitely unless
 * `timeout` is set; an expired timeout throws loqkit's `LockTimeoutError`.
 * With `predicate`, a skipped action resolves `undefined`.
 *
 * @example
 * await withFileLock(["cache", "appkit"], async () => {
 *   await migrate();
 * });
 */
export async function withFileLock<T>(
  key: unknown,
  fn: () => T | Promise<T>,
  options: FileLockOptions & { readonly predicate: NonNullable<FileLockOptions["predicate"]> },
): Promise<T | undefined>;
export async function withFileLock<T>(
  key: unknown,
  fn: () => T | Promise<T>,
  options?: FileLockOptions,
): Promise<T>;
export async function withFileLock<T>(
  key: unknown,
  fn: () => T | Promise<T>,
  options: FileLockOptions = {},
): Promise<T | undefined> {
  const result = await withLock({}, fn, {
    ...options,
    key,
    // Loqkit's worker-thread layer names Web Locks with its hashed key. Node refuses a name
    // that starts with "-", so about one key in sixty would fail there. The file layers
    // already exclude other threads.
    scope: { worker: false },
    // Loqkit otherwise derives the namespace from the working directory, so processes
    // started in different directories would take different locks.
    namespace: "@dbx-tools/core",
  });
  return result.value as T;
}
