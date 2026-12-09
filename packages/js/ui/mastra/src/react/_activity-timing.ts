import { createElement, useLayoutEffect, useReducer, useRef, useSyncExternalStore } from "react";
import { formatChatMetricValue } from "./selected-model-pill.tsx";
import type { BrowserMessageTimestamps } from "../support/browser-transcript.ts";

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
  private turn: { started?: number; ended?: number; running: boolean } | undefined;
  private active = false;

  observe(
    observations: readonly ActivityTimingObservation[],
    active: boolean,
    now: number,
    timestamps?: BrowserMessageTimestamps,
    wallNow = Date.now(),
  ): void {
    if (!Number.isFinite(now) || now < 0) return;
    const started = timestamps ? Date.parse(timestamps.createdAt) : NaN;
    const completed = timestamps?.completedAt ? Date.parse(timestamps.completedAt) : NaN;
    if (
      Number.isFinite(started) &&
      Number.isFinite(wallNow) &&
      started <= wallNow &&
      (!Number.isFinite(completed) || completed >= started)
    ) {
      if (active || Number.isFinite(completed)) {
        this.turn ??= { started: now - (wallNow - started), running: active };
        if (!active && Number.isFinite(completed)) {
          // A native pair is authoritative even if the wall clock moved during the turn.
          this.turn.started = now - (completed - started);
          this.turn.ended = now;
          this.turn.running = false;
        }
      }
    } else if (this.initialized && !this.active && active) {
      // A witnessed turn transition is usable; mounting a running-looking history row is not.
      this.turn = { started: now, running: true };
    }
    if (this.turn?.running && !active) {
      this.turn.ended ??= now;
      this.turn.running = false;
    }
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
    this.active = active;
    this.initialized = true;
  }

  running(id?: string): boolean {
    const entry = id === undefined ? this.turn : this.entries.get(id);
    return entry?.running === true && entry.started !== undefined;
  }

  get ticking(): boolean {
    return (
      this.running() ||
      [...this.entries.values()].some((entry) => entry.running && entry.started !== undefined)
    );
  }

  elapsed(id: string | undefined, now: number): number | undefined {
    const entry = id === undefined ? this.turn : this.entries.get(id);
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
  id?: string;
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
  timestamps?: BrowserMessageTimestamps,
) {
  const projection = useRef(new ActivityTimingProjection());
  const [, update] = useReducer((value: number) => value + 1, 0);
  const prior = useRef<
    | {
        observations: readonly ActivityTimingObservation[];
        active: boolean;
        createdAt?: string;
        completedAt?: string;
      }
    | undefined
  >(undefined);
  useLayoutEffect(() => {
    const previous = prior.current;
    if (
      previous?.active === active &&
      previous.createdAt === timestamps?.createdAt &&
      previous.completedAt === timestamps?.completedAt &&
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
    projection.current.observe(observations, active, performance.now(), timestamps);
    prior.current = {
      observations,
      active,
      createdAt: timestamps?.createdAt,
      completedAt: timestamps?.completedAt,
    };
    update();
  }, [observations, active, timestamps?.createdAt, timestamps?.completedAt]);
  return {
    duration: (id: string) => projection.current.elapsed(id, performance.now()),
    elapsed: (id?: string) =>
      projection.current.elapsed(id, performance.now()) === undefined
        ? undefined
        : createElement(ActivityElapsed, { projection: projection.current, id, active }),
  };
}
