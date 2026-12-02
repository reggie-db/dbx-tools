/** Safe browser storage access and React state persistence. */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";

/** Browser storage scope. */
export type BrowserStorageKind = "local" | "session";

/** Minimal browser-storage contract used by persistence helpers and tests. */
export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Resolve browser storage without throwing during SSR or restricted browser sessions. */
export function browserStorage(kind: BrowserStorageKind = "local"): StorageLike | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return kind === "session" ? window.sessionStorage : window.localStorage;
  } catch {
    return undefined;
  }
}

/** Read one item without propagating browser-storage failures. */
export function readStoredItem(
  key: string,
  storage: StorageLike | undefined = browserStorage(),
): string | undefined {
  try {
    return storage?.getItem(key) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Write one item and report whether persistence succeeded. */
export function writeStoredItem(
  key: string,
  value: string,
  storage: StorageLike | undefined = browserStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Remove one item and report whether persistence succeeded. */
export function removeStoredItem(
  key: string,
  storage: StorageLike | undefined = browserStorage(),
): boolean {
  try {
    if (!storage) return false;
    storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** Serialization policy for {@link useStoredState}. */
export interface StoredStateOptions<T> {
  /** Browser scope or explicit storage implementation. */
  storage?: BrowserStorageKind | StorageLike;
  /** Convert stored text into state. Throw to use the fallback value. */
  parse?: (value: string) => T;
  /** Convert state into stored text. */
  serialize?: (value: T) => string;
}

function initialValue<T>(initial: T | (() => T)): T {
  return typeof initial === "function" ? (initial as () => T)() : initial;
}

/** React state that persists updates without failing when browser storage is unavailable. */
export function useStoredState<T>(
  key: string,
  initial: T | (() => T),
  options: StoredStateOptions<T> = {},
): readonly [T, Dispatch<SetStateAction<T>>] {
  const initialRef = useRef(initial);
  const parseRef = useRef(options.parse);
  const serializeRef = useRef(options.serialize);
  initialRef.current = initial;
  parseRef.current = options.parse;
  serializeRef.current = options.serialize;
  const storage = useMemo(
    () =>
      typeof options.storage === "string"
        ? browserStorage(options.storage)
        : (options.storage ?? browserStorage()),
    [options.storage],
  );
  const read = useCallback(() => {
    const fallback = initialValue(initialRef.current);
    const stored = readStoredItem(key, storage);
    if (stored === undefined) return fallback;
    try {
      return parseRef.current ? parseRef.current(stored) : (stored as T);
    } catch {
      return fallback;
    }
  }, [key, storage]);
  const [value, setValue] = useState<T>(read);

  useEffect(() => setValue(read()), [read]);

  const setStoredValue = useCallback<Dispatch<SetStateAction<T>>>(
    (next) => {
      setValue((current) => {
        const resolved = typeof next === "function" ? (next as (value: T) => T)(current) : next;
        writeStoredItem(key, serializeRef.current?.(resolved) ?? String(resolved), storage);
        return resolved;
      });
    },
    [key, storage],
  );

  return [value, setStoredValue] as const;
}
