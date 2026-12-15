/** Bounded process-local model activity for AI Decide routing. */

/** Default rolling window exposed to AI Decide. */
export const AI_DECIDE_ACTIVITY_WINDOW_MS = 5 * 60_000;

const ACTIVITY_BUCKET_MS = 60_000;

/** Recent completed calls for one candidate model. */
export interface AiDecideRecentActivity {
  readonly windowSeconds: number;
  readonly calls: number;
  readonly failures: number;
  readonly httpStatusCounts: Readonly<Record<string, number>>;
  readonly lastFailureAt?: string;
  readonly lastFailureSecondsAgo?: number;
  readonly lastRateLimitAt?: string;
  readonly lastRateLimitSecondsAgo?: number;
}

interface ActivityBucket {
  calls: number;
  failures: number;
  readonly httpStatusCounts: Record<string, number>;
  readonly lastSeenAt: Record<string, number>;
}

/**
 * Retain minute-bucketed HTTP outcomes for a bounded rolling window.
 *
 * This is process-local routing evidence, not durable model quality metadata.
 * A status of 400 or greater counts as a failed call.
 */
export class AiDecideActivityTracker {
  private readonly models = new Map<string, Map<number, ActivityBucket>>();
  private readonly unavailable = new Map<string, number>();

  constructor(
    private readonly windowMs = AI_DECIDE_ACTIVITY_WINDOW_MS,
    private readonly now: () => number = Date.now,
  ) {
    if (!Number.isFinite(windowMs) || windowMs <= 0) {
      throw new Error("AI Decide activity window must be a positive finite duration.");
    }
  }

  /** Record one completed HTTP attempt for a real model. */
  record(model: string, status: number, at = this.now()): void {
    if (!model.trim()) throw new Error("AI Decide activity requires a model identifier.");
    if (!Number.isInteger(status) || status < 100 || status > 599) {
      throw new Error(`AI Decide activity requires an HTTP status, received ${status}.`);
    }
    this.prune(at);
    const bucketStart = Math.floor(at / ACTIVITY_BUCKET_MS) * ACTIVITY_BUCKET_MS;
    let buckets = this.models.get(model);
    if (!buckets) {
      buckets = new Map();
      this.models.set(model, buckets);
    }
    let bucket = buckets.get(bucketStart);
    if (!bucket) {
      bucket = { calls: 0, failures: 0, httpStatusCounts: {}, lastSeenAt: {} };
      buckets.set(bucketStart, bucket);
    }
    bucket.calls += 1;
    if (status >= 400) bucket.failures += 1;
    const key = String(status);
    bucket.httpStatusCounts[key] = (bucket.httpStatusCounts[key] ?? 0) + 1;
    bucket.lastSeenAt[key] = Math.max(bucket.lastSeenAt[key] ?? 0, at);
    if (status >= 200 && status < 300) this.unavailable.delete(model);
  }

  /**
   * Temporarily exclude an exact configured model identity from automatic routing.
   * Cooldowns only extend unless `replace` applies a more precise upstream retry hint.
   */
  markUnavailable(
    model: string,
    cooldownMs: number,
    options: { readonly replace?: boolean; readonly at?: number } = {},
  ): void {
    if (!model.trim()) throw new Error("AI Decide availability requires a model identifier.");
    if (!Number.isFinite(cooldownMs) || cooldownMs <= 0) {
      throw new Error("AI Decide availability cooldown must be a positive finite duration.");
    }
    const at = options.at ?? this.now();
    this.prune(at);
    const until = at + cooldownMs;
    this.unavailable.set(
      model,
      options.replace ? until : Math.max(this.unavailable.get(model) ?? 0, until),
    );
  }

  /** Remaining cooldown, or zero when the model may be attempted again. */
  retryAfterMs(model: string, at = this.now()): number {
    this.prune(at);
    return Math.max(0, (this.unavailable.get(model) ?? at) - at);
  }

  /** Return combined activity for distinct model identities, omitting empty windows. */
  snapshot(model: string | readonly string[], at = this.now()): AiDecideRecentActivity | undefined {
    this.prune(at);
    const identities = new Set(typeof model === "string" ? [model] : model);
    const buckets = [...identities].flatMap((identity) => [
      ...(this.models.get(identity)?.values() ?? []),
    ]);
    if (buckets.length === 0) return undefined;
    const activity = {
      windowSeconds: Math.ceil(this.windowMs / 1_000),
      calls: 0,
      failures: 0,
      httpStatusCounts: {} as Record<string, number>,
    };
    let lastFailureAt: number | undefined;
    let lastRateLimitAt: number | undefined;
    for (const bucket of buckets) {
      activity.calls += bucket.calls;
      activity.failures += bucket.failures;
      for (const [status, count] of Object.entries(bucket.httpStatusCounts)) {
        activity.httpStatusCounts[status] = (activity.httpStatusCounts[status] ?? 0) + count;
        const seenAt = bucket.lastSeenAt[status];
        if (seenAt === undefined) continue;
        if (Number(status) >= 400) lastFailureAt = Math.max(lastFailureAt ?? 0, seenAt);
        if (status === "429") lastRateLimitAt = Math.max(lastRateLimitAt ?? 0, seenAt);
      }
    }
    return activity.calls > 0
      ? {
          ...activity,
          ...(lastFailureAt !== undefined
            ? {
                lastFailureAt: new Date(lastFailureAt).toISOString(),
                lastFailureSecondsAgo: Math.max(0, Math.floor((at - lastFailureAt) / 1_000)),
              }
            : {}),
          ...(lastRateLimitAt !== undefined
            ? {
                lastRateLimitAt: new Date(lastRateLimitAt).toISOString(),
                lastRateLimitSecondsAgo: Math.max(0, Math.floor((at - lastRateLimitAt) / 1_000)),
              }
            : {}),
        }
      : undefined;
  }

  private prune(at: number): void {
    for (const [model, until] of this.unavailable) {
      if (until <= at) this.unavailable.delete(model);
    }
    const oldestBucket = Math.floor((at - this.windowMs) / ACTIVITY_BUCKET_MS) * ACTIVITY_BUCKET_MS;
    for (const [model, buckets] of this.models) {
      for (const startedAt of buckets.keys()) {
        if (startedAt < oldestBucket) buckets.delete(startedAt);
      }
      if (buckets.size === 0) this.models.delete(model);
    }
  }
}
