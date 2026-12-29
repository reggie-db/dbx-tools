import { shorthandToMilliseconds } from "cacheable";
import type { RefreshAfterWrite } from "./cache.ts";

export function resolveDuration<T>(
  configured: RefreshAfterWrite<T>,
  value: T,
  name: string,
): number {
  const duration = typeof configured === "function" ? configured(value) : configured;
  const resolved = typeof duration === "number" ? duration : shorthandToMilliseconds(duration);
  if (resolved === undefined || !Number.isFinite(resolved) || resolved <= 0) {
    throw new RangeError(`${name} must resolve to a positive duration`);
  }
  return resolved;
}

export function positiveInteger(value: number | undefined, fallback: number, name: string): number {
  const resolved = value ?? fallback;
  if (!Number.isInteger(resolved) || resolved <= 0) {
    throw new RangeError(`${name} must be a positive integer`);
  }
  return resolved;
}
