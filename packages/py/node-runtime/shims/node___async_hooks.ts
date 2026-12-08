/** Async context compatibility used by Node packages bundled for PythonMonkey. */

/**
 * PythonMonkey runs JavaScript on one event-loop thread. Retain the active
 * store until an asynchronous callback settles so bundled cache refreshes can
 * read their request-local staged values across `await` boundaries.
 */
export class AsyncLocalStorage<T> {
  private store: T | undefined;

  /** Return the store active for the current callback. */
  getStore(): T | undefined {
    return this.store;
  }

  /** Run a callback with one active store and restore the previous value. */
  run<R, TArgs extends unknown[]>(
    store: T,
    callback: (...args: TArgs) => R,
    ...args: TArgs
  ): R {
    const previous = this.store;
    this.store = store;
    try {
      const result = callback(...args);
      if (result instanceof Promise) {
        return result.finally(() => {
          this.store = previous;
        }) as R;
      }
      this.store = previous;
      return result;
    } catch (error) {
      this.store = previous;
      throw error;
    }
  }

  /** Replace the active store for subsequent callbacks. */
  enterWith(store: T): void {
    this.store = store;
  }

  /** Clear the active store. */
  disable(): void {
    this.store = undefined;
  }
}
