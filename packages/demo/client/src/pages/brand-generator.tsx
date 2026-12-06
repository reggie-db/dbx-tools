import {
  Button,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@databricks/appkit-ui/react";
import { errorMessage, type BrandContext } from "@dbx-tools/shared-core";
import {
  BrandGenerationRequestSchema,
  type BrandGenerationProgressEvent,
  type BrandGenerationRequest,
  type BrandGenerationRun,
  type BrandHistoryEntry,
  type BrandPackage,
  type GeneratorPluginClient,
} from "@dbx-tools/shared-generator";
import { ArrowRight, ChevronDown, SlidersHorizontal } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { BrandGenerationActivity } from "./brand-generation-activity.tsx";
import { BrandPackagePreview } from "./brand-package-preview.tsx";
import "./brand-generator.css";
import { ActivityPresentationMenu, useChatPreferences } from "@/chat-preferences";

interface BrandGeneratorProps {
  client: GeneratorPluginClient;
  activeBrand: BrandContext;
  onApply: (brand: BrandContext) => void;
}

export function BrandGenerator({ client, activeBrand, onApply }: BrandGeneratorProps) {
  const { activityPresentation } = useChatPreferences();
  const componentId = useId();
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [brief, setBrief] = useState("");
  const [request, setRequest] = useState<BrandGenerationRequest>();
  const [activity, setActivity] = useState<BrandGenerationProgressEvent[]>([]);
  const [status, setStatus] = useState<BrandGenerationRun["status"] | "idle">("idle");
  const [error, setError] = useState<string>();
  const [connected, setConnected] = useState(true);
  const [latestGenerated, setLatestGenerated] = useState<BrandPackage>();
  const [history, setHistory] = useState<BrandHistoryEntry[]>([]);
  const [historyError, setHistoryError] = useState<string>();
  const [selectedHistory, setSelectedHistory] = useState("");
  const abortRef = useRef<AbortController | undefined>(undefined);
  const runIdRef = useRef<string | undefined>(undefined);
  const historyAbortRef = useRef<AbortController | undefined>(undefined);
  const running = status === "running";
  const generated = selectedHistory
    ? history.find((entry) => entry.id === selectedHistory)?.package
    : latestGenerated;

  useEffect(() => {
    if (generated) onApply(generated.brand);
  }, [generated, onApply]);

  const refreshHistory = useCallback(async () => {
    historyAbortRef.current?.abort();
    const controller = new AbortController();
    historyAbortRef.current = controller;
    try {
      const entries = await client.brandHistory({ signal: controller.signal });
      if (!controller.signal.aborted) {
        setHistory(entries);
        setHistoryError(undefined);
      }
    } catch (cause) {
      if (!controller.signal.aborted) setHistoryError(errorMessage(cause));
    }
  }, [client]);

  const observeRun = useCallback(
    async (initial: BrandGenerationRun, controller: AbortController) => {
      runIdRef.current = initial.id;
      setRequest(initial.request);
      setName(initial.request.name ?? "");
      setWebsite(initial.request.website ?? "");
      setBrief(initial.request.prompt ?? "");
      setError(undefined);
      setStatus(initial.status);
      for await (const run of client.watchBrandRun(initial, {
        signal: controller.signal,
        onConnectionChange: (value) => {
          if (!controller.signal.aborted) setConnected(value);
        },
      })) {
        if (controller.signal.aborted) return;
        const events = run.events.filter(
          (event): event is BrandGenerationProgressEvent => event.type === "progress",
        );
        setActivity(events);
        for (const event of run.events) {
          if (event.type === "error") setError(event.message);
          if (event.type === "result") {
            setLatestGenerated(event.package);
          }
        }
        setStatus(run.status);
        if (run.status === "complete") void refreshHistory();
      }
    },
    [client, refreshHistory],
  );

  useEffect(() => {
    void refreshHistory();
    const controller = new AbortController();
    abortRef.current = controller;
    void client
      .brandRun({ signal: controller.signal })
      .then(async (run) => {
        if (run && !controller.signal.aborted) await observeRun(run, controller);
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) {
          setError(errorMessage(cause));
          setStatus("error");
        }
      })
      .finally(() => {
        if (abortRef.current === controller) abortRef.current = undefined;
      });
    return () => {
      controller.abort();
      abortRef.current?.abort();
      abortRef.current = undefined;
      historyAbortRef.current?.abort();
    };
  }, [client, observeRun, refreshHistory]);

  const generate = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (abortRef.current) return;
    const input = BrandGenerationRequestSchema.safeParse({
      ...(name.trim() ? { name: name.trim() } : {}),
      ...(website.trim() ? { website: website.trim() } : {}),
      ...(brief.trim() ? { prompt: brief.trim() } : {}),
    });
    if (!input.success) {
      setError(input.error.issues.map((issue) => issue.message).join(" "));
      setStatus("error");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setRequest(input.data);
    setStatus("running");
    setError(undefined);
    setConnected(true);
    setActivity([]);
    try {
      const run = await client.startBrandRun(input.data, { signal: controller.signal });
      if (!controller.signal.aborted) await observeRun(run, controller);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(errorMessage(cause));
        setStatus("error");
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = undefined;
      }
    }
  };

  return (
    <section className="brand-generator text-foreground" aria-labelledby={`${componentId}-title`}>
      <header className="brand-studio-toolbar">
        <h1 id={`${componentId}-title`} className="text-xl font-semibold tracking-tight">
          Brand studio
        </h1>
        <div className="ml-auto flex min-w-0 items-center gap-1">
          {history.length ? (
            <Select
              value={selectedHistory || "current"}
              onValueChange={(value) => {
                const entry = history.find((item) => item.id === value);
                setSelectedHistory(entry?.id ?? "");
              }}
            >
              <SelectTrigger className="brand-history-select" aria-label="Saved brands">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="current">
                  {latestGenerated ? "Latest generation" : "Current brand"}
                </SelectItem>
                {history.map((entry) => (
                  <SelectItem key={entry.id} value={entry.id}>
                    {entry.package.brand.name} · {new Date(entry.generatedAt).toLocaleDateString()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
          <ActivityPresentationMenu />
        </div>
      </header>
      <div className="brand-research-composer" aria-label="Brand generation controls">
        {running && request ? (
          <div className="brand-submitted-request" aria-label="Submitted request">
            <div className="min-w-0 space-y-1">
              <p className="text-sm font-semibold [overflow-wrap:anywhere]">
                Researching {request.name ?? "your brand brief"}
              </p>
              <p className="text-xs text-muted-foreground">Continues in the background</p>
              {request.website || request.prompt ? (
                <details className="brand-request-details">
                  <summary>
                    Request details <ChevronDown className="size-3.5" aria-hidden="true" />
                  </summary>
                  {request.website ? <p>{request.website}</p> : null}
                  {request.prompt ? <p>{request.prompt}</p> : null}
                </details>
              ) : null}
            </div>
            <Button
              type="button"
              variant="ghost"
              className="brand-touch-target"
              aria-label="Cancel generation"
              onClick={async () => {
                const id = runIdRef.current;
                if (!id) return;
                try {
                  await client.cancelBrandRun(id);
                  abortRef.current?.abort();
                  abortRef.current = undefined;
                  setStatus("cancelled");
                } catch (cause) {
                  setError(`Could not cancel generation: ${errorMessage(cause)}`);
                }
              }}
            >
              Cancel
            </Button>
          </div>
        ) : (
          <form className="brand-research-form" onSubmit={generate}>
            <label htmlFor={`${componentId}-name`} className="text-sm font-medium">
              Brand name
            </label>
            <div className="brand-research-input-row">
              <Input
                id={`${componentId}-name`}
                className="brand-name-input"
                aria-label="Brand name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={200}
                autoComplete="organization"
                placeholder="Enter a brand name"
                required={!brief.trim()}
              />
              <Button
                type="submit"
                className="brand-touch-target"
                disabled={!name.trim() && !brief.trim()}
              >
                Generate <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
            <details className="brand-research-options">
              <summary>
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                Website & brief
                {website.trim() || brief.trim() ? <span className="brand-option-dot" /> : null}
                <ChevronDown className="ml-auto size-3.5" aria-hidden="true" />
              </summary>
              <div className="brand-research-options-fields">
                <div className="space-y-1.5">
                  <label htmlFor={`${componentId}-website`} className="text-sm font-medium">
                    Official website{" "}
                    <span className="font-normal text-muted-foreground">Optional</span>
                  </label>
                  <Input
                    id={`${componentId}-website`}
                    type="url"
                    inputMode="url"
                    value={website}
                    onChange={(event) => setWebsite(event.target.value)}
                    placeholder="https://www.databricks.com"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={`${componentId}-brief`} className="text-sm font-medium">
                    Brief <span className="font-normal text-muted-foreground">Optional</span>
                  </label>
                  <Textarea
                    id={`${componentId}-brief`}
                    value={brief}
                    onChange={(event) => setBrief(event.target.value)}
                    maxLength={2_000}
                    rows={3}
                    className="min-h-20 resize-y"
                    placeholder="What should the research focus on?"
                  />
                </div>
              </div>
            </details>
          </form>
        )}
      </div>
      {running || !selectedHistory ? (
        <BrandGenerationActivity
          events={activity}
          status={status}
          connected={connected}
          error={error}
          presentation={activityPresentation}
        />
      ) : null}
      {historyError ? (
        <div className="space-y-2 px-4 text-sm text-muted-foreground" role="alert">
          <p>Could not load saved brands: {historyError}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => void refreshHistory()}>
            Retry saved brands
          </Button>
        </div>
      ) : null}
      <BrandPackagePreview brand={activeBrand} brandPackage={generated} pending={running} />
    </section>
  );
}
