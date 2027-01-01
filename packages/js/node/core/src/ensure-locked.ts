/**
 * Check-lock-check installation of something that may already be present.
 *
 * @module
 */

import { withFileLock, type FileLockOptions } from "./file-lock.ts";

/** One lazily installed resource. */
export interface EnsureLockedOptions extends Pick<FileLockOptions, "lockDirectory" | "timeout"> {
  /** Stable cross-process identity of the resource. */
  readonly key: unknown;
  /** True when the resource is already present. Must be cheap and free of side effects. */
  readonly check: () => boolean | PromiseLike<boolean>;
  /**
   * Permission to install, evaluated under the lock and only when `check` fails.
   * Any sync or async predicate works, including `predicate.createAsync` ones.
   */
  readonly when?: () => unknown;
  /** Create the resource. Runs under the lock at most once per successful `check`. */
  readonly install: () => unknown;
}

/** `present`: nothing to do. `installed`: this call created it. `declined`: `when` refused. */
export type EnsureLockedOutcome = "present" | "installed" | "declined";

/**
 * Check, lock, check again, then install what is missing.
 *
 * `install` must leave `check` true, otherwise this throws. A failed install
 * releases the lock, so a later caller can retry.
 */
export async function ensureLocked(options: EnsureLockedOptions): Promise<EnsureLockedOutcome> {
  const { key, check, when, install, lockDirectory, timeout } = options;
  const outcome = await withFileLock<EnsureLockedOutcome>(
    ["ensureLocked", key],
    async () => {
      if (when && !(await when())) return "declined";
      await install();
      if (!(await check())) {
        throw new Error(`install did not produce the expected resource: ${JSON.stringify(key)}`);
      }
      return "installed";
    },
    {
      predicate: async () => !(await check()),
      ...(lockDirectory === undefined ? {} : { lockDirectory }),
      ...(timeout === undefined ? {} : { timeout }),
    },
  );
  return outcome ?? "present";
}
