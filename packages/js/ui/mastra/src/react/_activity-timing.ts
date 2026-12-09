import { createElement, useLayoutEffect, useReducer, useRef, useSyncExternalStore } from "react";
import { formatChatMetricValue } from "./selected-model-pill.tsx";

/** A lifecycle observation, never a copy of native events or tool payloads. */
export interface ActivityTimingObservation {
  id: string;
  running: boolean;
  /** True only for actual running evidence, not queued tools or approvals. */
  execution: boolean;
}

/** Bounded session-only timing. Initial/reloaded rows deliberately have no inferred start. */
export class ActivityTimingProjection {
  private initialized = false;
  private entries = new Map<string, { started?: number; ended?: number; running: boolean }>();

  observe(observations: readonly ActivityTimingObservation[], active: boolean, now: number): void {
    if (!Number.isFinite(now) || now < 0) return;
    const present = new Set(observations.map((item) => item.id));
    for (const id of this.entries.keys()) if (!present.has(id)) this.entries.delete(id);
    for (const item of observations) {
      let entry = this.entries.get(item.id);
      const running = active && item.running && item.execution;
      if (!entry && this.entries.size < 2_000) {
        entry = { running, ...(this.initialized && running ? { started: now } : {}) };
        this.entries.set(item.id, entry);
      } else if (entry) {
        if (!entry.running && running && entry.ended === undefined && this.initialized) {
          entry.started = now;
        }
        if (entry.running && !running && entry.started !== undefined) entry.ended = now;
        entry.running = running && entry.ended === undefined;
      }
    }
    this.initialized = true;
  }

  running(id: string): boolean {
    const entry = this.entries.get(id);
    return entry?.running === true && entry.started !== undefined;
  }

  get ticking(): boolean {
    return [...this.entries.values()].some((entry) => entry.running && entry.started !== undefined);
  }

  elapsed(id: string, now: number): number | undefined {
    const entry = this.entries.get(id);
    if (entry?.started === undefined || !Number.isFinite(now)) return undefined;
    const elapsed = (entry.ended ?? now) - entry.started;
    return elapsed >= 0 ? elapsed : undefined;
  }
}

// One ticking subscription for all mounted projections. No row starts a clock on mount.
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | undefined;
let tick = 0;
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  timer ??= setInterval(() => {
    tick = performance.now();
    for (const notify of listeners) notify();
  }, 1_000);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      clearInterval(timer);
      timer = undefined;
    }
  };
};
const idleSubscribe = () => () => {};
const snapshot = () => tick;
const serverSnapshot = () => 0;

/** Only mounted elapsed fields subscribe; collapsed/paged-out rows retain observation without ticking. */
function ActivityElapsed({
  projection,
  id,
  active,
}: {
  projection: ActivityTimingProjection;
  id: string;
  active: boolean;
}) {
  useSyncExternalStore(
    active && projection.running(id) ? subscribe : idleSubscribe,
    snapshot,
    serverSnapshot,
  );
  const duration = projection.elapsed(id, performance.now());
  return duration === undefined ? null : formatChatMetricValue("time", duration);
}

/** Observe once per turn projection; only trustworthy live transitions acquire a session clock. */
export function useActivityTiming(
  observations: readonly ActivityTimingObservation[],
  active: boolean,
) {
  const projection = useRef(new ActivityTimingProjection());
  const [, update] = useReducer((value: number) => value + 1, 0);
  const prior = useRef<
    { observations: readonly ActivityTimingObservation[]; active: boolean } | undefined
  >(undefined);
  useLayoutEffect(() => {
    const previous = prior.current;
    if (
      previous?.active === active &&
      previous.observations.length === observations.length &&
      observations.every((item, index) => {
        const earlier = previous.observations[index];
        return (
          earlier?.id === item.id &&
          earlier.running === item.running &&
          earlier.execution === item.execution
        );
      })
    ) {
      return;
    }
    projection.current.observe(observations, active, performance.now());
    prior.current = { observations, active };
    update();
  }, [observations, active]);
  return {
    duration: (id: string) => projection.current.elapsed(id, performance.now()),
    elapsed: (id: string) =>
      projection.current.elapsed(id, performance.now()) === undefined
        ? undefined
        : createElement(ActivityElapsed, { projection: projection.current, id, active }),
  };
}
