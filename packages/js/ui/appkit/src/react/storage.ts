/** Safe browser storage access and React state persistence. */

import { WebStorageFileSystem, type WebStorageLike } from "@dbx-tools/shared-fs";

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
export type BrowserStorageKind = "local" | "session" | "auto";

/** Minimal browser-storage contract used by persistence helpers and tests. */
export type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** Browser globals used to resolve local or session storage. */
export interface BrowserStorageHost {
  readonly localStorage: Storage;
  readonly sessionStorage: Storage;
}

function accessibleStorage(storage: Storage): Storage | undefined {
  try {
    void storage.length;
    return storage;
  } catch {
    return undefined;
  }
}

function hostStorage(
  host: BrowserStorageHost,
  kind: Exclude<BrowserStorageKind, "auto">,
): Storage | undefined {
  try {
    return kind === "local" ? host.localStorage : host.sessionStorage;
  } catch {
    return undefined;
  }
}

interface ResolvedBrowserStorage {
  kind: Exclude<BrowserStorageKind, "auto">;
  storage: Storage;
}

function resolveBrowserStorage(
  kind: BrowserStorageKind,
  host: BrowserStorageHost | undefined,
): ResolvedBrowserStorage | undefined {
  if (!host) return undefined;
  if (kind === "local" || kind === "session") {
    const candidate = hostStorage(host, kind);
    const storage = candidate ? accessibleStorage(candidate) : undefined;
    return storage ? { kind, storage } : undefined;
  }
  const localCandidate = hostStorage(host, "local");
  const local = localCandidate ? accessibleStorage(localCandidate) : undefined;
  if (local) return { kind: "local", storage: local };
  const sessionCandidate = hostStorage(host, "session");
  const session = sessionCandidate ? accessibleStorage(sessionCandidate) : undefined;
  return session ? { kind: "session", storage: session } : undefined;
}

/** Resolve browser storage without throwing during SSR or restricted browser sessions. */
export function browserStorage(
  kind: BrowserStorageKind = "local",
  host: BrowserStorageHost | undefined = typeof window === "undefined" ? undefined : window,
): Storage | undefined {
  return resolveBrowserStorage(kind, host)?.storage;
}

const browserFileSystems = new WeakMap<
  WebStorageLike,
  Map<Exclude<BrowserStorageKind, "auto">, WebStorageFileSystem>
>();

/** Resolve a reusable portable filesystem over local, session, or automatic browser storage. */
export function browserStorageFileSystem(
  kind: BrowserStorageKind = "auto",
  host: BrowserStorageHost | undefined = typeof window === "undefined" ? undefined : window,
): WebStorageFileSystem | undefined {
  const resolved = resolveBrowserStorage(kind, host);
  if (!resolved) return undefined;
  const { kind: selectedKind, storage } = resolved;
  let byKind = browserFileSystems.get(storage);
  if (!byKind) {
    byKind = new Map();
    browserFileSystems.set(storage, byKind);
  }
  const existing = byKind.get(selectedKind);
  if (existing) return existing;
  const filesystem = new WebStorageFileSystem({
    storage,
    id: `browser-${selectedKind}`,
    root: "/browser",
    namespace: `dbx-tools.${selectedKind}`,
  });
  byKind.set(selectedKind, filesystem);
  return filesystem;
}

/** Append a resource identifier while preserving existing keys on ungated hosts. */
export function scopedStorageKey(key: string, resourceScope?: string): string {
  return resourceScope ? `${key}:${encodeURIComponent(resourceScope)}` : key;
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

/** Persist updates when a key and browser storage are available. Omit the key for memory only. */
export function useStoredState<T>(
  key: string | undefined,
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
    if (key === undefined) return fallback;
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
        if (key !== undefined) {
          writeStoredItem(key, serializeRef.current?.(resolved) ?? String(resolved), storage);
        }
        return resolved;
      });
    },
    [key, storage],
  );

  return [value, setStoredValue] as const;
}
