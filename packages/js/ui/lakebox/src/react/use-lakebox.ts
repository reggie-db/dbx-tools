import { errorMessage } from "@dbx-tools/shared-core";
import type {
  LakeboxMetricsSnapshot,
  LakeboxService,
  LakeboxSummary,
} from "@dbx-tools/shared-lakebox";
import { useCallback, useEffect, useRef, useState } from "react";
import type { LakeboxClient } from "./client.ts";
import { resolveServiceUrl } from "./service-url.ts";

const ACTIVE_REFRESH_MS = 3_000;
const IDLE_REFRESH_MS = 20_000;
const METRICS_CAPACITY = 60;

/** Lakebox state and actions shared by the panel and the indicator. */
export interface LakeboxState {
  summary?: LakeboxSummary;
  loading: boolean;
  error?: string;
  /** Operations in flight, keyed by `lakebox:<action>` or `service:<name>:<action>`. */
  busy: ReadonlySet<string>;
  refresh: () => Promise<void>;
  start: () => Promise<void>;
  stop: () => Promise<void>;
  /** Starts a service when needed, then opens it after it reports ready. */
  open: (service: LakeboxService) => Promise<void>;
  startService: (name: string) => Promise<void>;
  stopService: (name: string) => Promise<void>;
  removeService: (name: string) => Promise<void>;
  clearError: () => void;
}

/** Returns whether the Lakebox or one of its services is changing state. */
export function lakeboxTransitioning(summary: LakeboxSummary | undefined): boolean {
  return Boolean(
    summary &&
    (summary.status === "starting" ||
      summary.status === "stopping" ||
      summary.services.some((service) => service.state === "starting")),
  );
}

/**
 * Loads the current user's Lakebox summary, refreshes it while visible, and
 * exposes lifecycle and service actions. Polling is faster while anything is
 * starting or stopping.
 */
export function useLakebox(client: LakeboxClient, enabled = true): LakeboxState {
  const [summary, setSummary] = useState<LakeboxSummary>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());
  const lifecycle = useRef<{ client: LakeboxClient; controller: AbortController }>(undefined);
  const refreshing = useRef<typeof lifecycle.current>(undefined);

  const refresh = useCallback(async () => {
    const request = lifecycle.current;
    if (!enabled || request?.client !== client || refreshing.current === request) {
      return;
    }
    refreshing.current = request;
    try {
      const next = await client.status(request.controller.signal);
      if (refreshing.current === request && !request.controller.signal.aborted) {
        setSummary(next);
        setError(undefined);
      }
    } catch (caught) {
      if (refreshing.current === request && !request.controller.signal.aborted) {
        setError(errorMessage(caught));
      }
    } finally {
      if (refreshing.current === request) {
        refreshing.current = undefined;
        setLoading(false);
      }
    }
  }, [client, enabled]);

  useEffect(() => {
    setSummary(undefined);
    setError(undefined);
    setBusy(new Set());
    setLoading(enabled);
    if (!enabled) return;
    const session = { client, controller: new AbortController() };
    lifecycle.current = session;
    void refresh();
    return () => {
      session.controller.abort();
      lifecycle.current = undefined;
      refreshing.current = undefined;
    };
  }, [client, enabled, refresh]);

  const transitioning = lakeboxTransitioning(summary);
  useEffect(() => {
    if (!enabled) return;
    const tick = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const interval = window.setInterval(tick, transitioning ? ACTIVE_REFRESH_MS : IDLE_REFRESH_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [enabled, refresh, transitioning]);

  const run = useCallback(
    async (key: string, action: (signal: AbortSignal) => Promise<void>) => {
      const session = lifecycle.current;
      if (!enabled || session?.client !== client) return;
      const { signal } = session.controller;
      setBusy((current) => new Set(current).add(key));
      setError(undefined);
      try {
        await action(signal);
      } catch (caught) {
        if (!signal.aborted) setError(errorMessage(caught));
      } finally {
        if (!signal.aborted) {
          setBusy((current) => {
            const next = new Set(current);
            next.delete(key);
            return next;
          });
          await refresh();
        }
      }
    },
    [client, enabled, refresh],
  );

  const updateService = useCallback((service: LakeboxService) => {
    setSummary((current) =>
      current
        ? {
            ...current,
            services: current.services.some((candidate) => candidate.name === service.name)
              ? current.services.map((candidate) =>
                  candidate.name === service.name ? service : candidate,
                )
              : [...current.services, service],
          }
        : current,
    );
  }, []);

  return {
    summary,
    loading,
    ...(error ? { error } : {}),
    busy,
    refresh,
    start: () =>
      run("lakebox:start", async (signal) => {
        setSummary((current) => (current ? { ...current, status: "starting" } : current));
        const next = await client.start();
        if (!signal.aborted) setSummary(next);
      }),
    stop: () =>
      run("lakebox:stop", async (signal) => {
        setSummary((current) => (current ? { ...current, status: "stopping" } : current));
        const next = await client.stop();
        if (!signal.aborted) setSummary(next);
      }),
    open: (service) => {
      if (!enabled || lifecycle.current?.client !== client) return Promise.resolve();
      if (service.state === "ready" && service.openUrl) {
        window.open(resolveServiceUrl(service.openUrl), "_blank", "noopener,noreferrer");
        return Promise.resolve();
      }
      return run(`service:${service.name}:start`, async (signal) => {
        updateService({ ...service, state: "starting" });
        const started = await client.startService(service.name);
        if (signal.aborted) return;
        updateService(started);
        if (started.state !== "ready" || !started.openUrl) {
          throw new Error(started.error ?? `${service.name} did not become ready`);
        }
        window.open(resolveServiceUrl(started.openUrl), "_blank", "noopener,noreferrer");
      });
    },
    startService: (name) =>
      run(`service:${name}:start`, async (signal) => {
        const service = await client.startService(name);
        if (!signal.aborted) updateService(service);
      }),
    stopService: (name) =>
      run(`service:${name}:stop`, async (signal) => {
        const service = await client.stopService(name);
        if (!signal.aborted) updateService(service);
      }),
    removeService: (name) =>
      run(`service:${name}:remove`, async () => {
        await client.removeService(name);
      }),
    clearError: () => setError(undefined),
  };
}

/**
 * Streams metrics while `enabled`, keeping a bounded recent series. The server
 * samples only while the Lakebox runs and at least one stream is open.
 */
export function useLakeboxMetrics(
  client: LakeboxClient,
  enabled: boolean,
): readonly LakeboxMetricsSnapshot[] {
  const [series, setSeries] = useState<readonly LakeboxMetricsSnapshot[]>([]);
  useEffect(() => {
    setSeries([]);
    if (!enabled) return;
    const controller = new AbortController();
    void (async () => {
      try {
        for await (const response of client.metricsStream(controller.signal)) {
          if (controller.signal.aborted) break;
          setSeries((current) => [...current, ...response.series].slice(-METRICS_CAPACITY));
        }
      } catch {
        // The stream closes when the Lakebox stops or the page navigates away.
      }
    })();
    return () => controller.abort();
  }, [client, enabled]);
  return series;
}
