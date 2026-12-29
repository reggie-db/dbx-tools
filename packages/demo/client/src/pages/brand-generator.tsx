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
import {
  deepEqual,
  defaultBrandContext,
  errorMessage,
  type BrandContext,
} from "@dbx-tools/shared-core";
import {
  BrandGenerationRequestSchema,
  type BrandGenerationProgressEvent,
  type BrandGenerationRequest,
  type BrandGenerationRun,
  type BrandHistoryEntry,
  type GeneratorPluginClient,
  type RepairBrandIconRequest,
} from "@dbx-tools/shared-generator";
import { IconTooltipButton } from "@dbx-tools/ui/react";
import {
  ArrowRight,
  Check,
  ChevronDown,
  LoaderCircle,
  Pencil,
  Plus,
  SlidersHorizontal,
  Trash2,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { BrandGenerationActivity } from "./brand-generation-activity.tsx";
import { BrandPackagePreview } from "./brand-package-preview.tsx";
import "./brand-generator.css";

interface BrandGeneratorProps extends Pick<ComponentProps<typeof BrandPackagePreview>, "children"> {
  client: GeneratorPluginClient;
  activeBrand: BrandContext;
  onApply: (brand: BrandContext) => void;
  editor?: ReactNode;
}

interface ObservedBrandRun {
  snapshot: BrandGenerationRun;
  connected: boolean;
  error?: string;
}

const matchesBrandRequest = (entry: BrandHistoryEntry, request: BrandGenerationRequest) =>
  entry.id === request.historyId ||
  (entry.request.name === request.name &&
    (!entry.request.website || entry.request.website === request.website) &&
    entry.request.prompt === request.prompt);

const runValue = (runId: string) => `run:${runId}`;
const historyValue = (historyId: string) => `history:${historyId}`;
const BUILT_IN_BRAND_VALUE = "built-in:dbx-tools";
const runPackage = (run: BrandGenerationRun | undefined) =>
  run?.events
    .slice()
    .reverse()
    .find((event) => event.type === "result")?.package;

export function BrandGenerator({
  client,
  activeBrand,
  onApply,
  children,
  editor,
}: BrandGeneratorProps) {
  const componentId = useId();
  const [composerMode, setComposerMode] = useState<"new" | "update">();
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [brief, setBrief] = useState("");
  const [runs, setRuns] = useState<Record<string, ObservedBrandRun>>({});
  const [selectedRunId, setSelectedRunId] = useState("");
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string>();
  const [history, setHistory] = useState<BrandHistoryEntry[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState<string>();
  const [selectedHistory, setSelectedHistory] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [repairingIcon, setRepairingIcon] = useState<RepairBrandIconRequest["mode"]>();
  const [repairIconError, setRepairIconError] = useState<string>();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();
  const selectionRef = useRef("");
  const initialActiveBrand = useRef(activeBrand);
  const initializedHistory = useRef(false);
  const runControllers = useRef(new Map<string, AbortController>());
  const observedRuns = Object.values(runs);
  const activeRuns = observedRuns.filter(({ snapshot }) => snapshot.status === "running");
  const visibleRuns = observedRuns.filter(
    ({ snapshot }) => snapshot.status === "running" || snapshot.id === selectedRunId,
  );
  const selectedObservedRun = selectedRunId ? runs[selectedRunId] : undefined;
  const selectedRun = selectedObservedRun?.snapshot;
  const selectedEntry = history.find(
    (entry) => entry.id === (selectedRun?.request.historyId ?? selectedHistory),
  );
  const selectedResult = runPackage(selectedRun);
  const selectedActivity =
    selectedRun?.events.filter(
      (event): event is BrandGenerationProgressEvent => event.type === "progress",
    ) ?? [];
  const generated = selectedRun
    ? (selectedResult ?? selectedEntry?.package)
    : selectedEntry?.package;
  const currentBrandSelected = !selectedRunId && !selectedHistory && composerMode !== "new";
  const builtInSelected = currentBrandSelected && deepEqual(activeBrand, defaultBrandContext);
  const previewBrand = generated
    ? (selectedResult?.brand ?? activeBrand)
    : currentBrandSelected
      ? activeBrand
      : undefined;
  const running = selectedRun?.status === "running";
  const showingRun = Boolean(selectedRun);
  const selectedBrandUpdating = Boolean(
    selectedEntry &&
    activeRuns.some(({ snapshot }) => snapshot.request.historyId === selectedEntry.id),
  );
  const confirmingDelete = Boolean(selectedEntry && confirmDeleteId === selectedEntry.id);
  const deleteActionLabel = deleting
    ? "Deleting brand"
    : confirmingDelete
      ? "Confirm delete brand"
      : "Delete brand";
  const changed = Boolean(
    selectedEntry &&
    !selectedRun &&
    generated &&
    JSON.stringify(generated.brand) !== JSON.stringify(activeBrand),
  );

  const selectEntry = useCallback(
    (entry: BrandHistoryEntry | undefined, apply = true) => {
      selectionRef.current = entry ? historyValue(entry.id) : "new";
      setSelectedRunId("");
      setSelectedHistory(entry?.id ?? "");
      setName(entry ? (entry.request.name ?? entry.package.brand.name) : "");
      setWebsite(entry ? (entry.request.website ?? entry.package.brand.links.website) : "");
      setBrief(entry?.request.prompt ?? "");
      setStartError(undefined);
      setSaveError(undefined);
      setRepairIconError(undefined);
      setDeleteError(undefined);
      setConfirmDeleteId(undefined);
      setComposerMode(entry ? undefined : "new");
      if (entry && apply) onApply(entry.package.brand);
    },
    [onApply],
  );

  const selectBuiltInBrand = useCallback(() => {
    selectionRef.current = BUILT_IN_BRAND_VALUE;
    setSelectedRunId("");
    setSelectedHistory("");
    setName("");
    setWebsite("");
    setBrief("");
    setStartError(undefined);
    setSaveError(undefined);
    setRepairIconError(undefined);
    setDeleteError(undefined);
    setConfirmDeleteId(undefined);
    setComposerMode(undefined);
    onApply(defaultBrandContext);
  }, [onApply]);

  const refreshHistory = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const entries = await client.brandHistory({ signal });
        if (!signal?.aborted) {
          setHistory(entries);
          setHistoryError(undefined);
          return entries;
        }
      } catch (cause) {
        if (!signal?.aborted) setHistoryError(errorMessage(cause));
      }
      return undefined;
    },
    [client],
  );

  const observeRun = useCallback(
    async (initial: BrandGenerationRun, controller: AbortController) => {
      setRuns((current) => ({
        ...current,
        [initial.id]: { snapshot: initial, connected: true },
      }));
      try {
        for await (const run of client.watchBrandRun(initial, {
          signal: controller.signal,
          onConnectionChange: (connected) => {
            if (controller.signal.aborted) return;
            setRuns((current) => {
              const observed = current[initial.id];
              return observed ? { ...current, [initial.id]: { ...observed, connected } } : current;
            });
          },
        })) {
          if (controller.signal.aborted) return;
          const runError = run.events
            .slice()
            .reverse()
            .find((event) => event.type === "error")?.message;
          setRuns((current) => ({
            ...current,
            [run.id]: {
              snapshot: run,
              connected: current[run.id]?.connected ?? true,
              ...(runError ? { error: runError } : {}),
            },
          }));
          const result = runPackage(run);
          if (result && selectionRef.current === runValue(run.id)) onApply(result.brand);
          if (run.status === "complete") {
            const entries = await refreshHistory(controller.signal);
            if (entries && selectionRef.current === runValue(run.id)) {
              const entry = entries.find((item) => matchesBrandRequest(item, run.request));
              if (entry) selectEntry(entry);
            }
          }
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setRuns((current) => {
            const observed = current[initial.id];
            return observed
              ? {
                  ...current,
                  [initial.id]: {
                    snapshot: { ...observed.snapshot, status: "error" },
                    connected: observed.connected,
                    error: errorMessage(cause),
                  },
                }
              : current;
          });
        }
      } finally {
        if (runControllers.current.get(initial.id) === controller) {
          runControllers.current.delete(initial.id);
        }
      }
    },
    [client, refreshHistory, selectEntry, onApply],
  );

  useEffect(() => {
    const controller = new AbortController();
    void refreshHistory(controller.signal)
      .then(async (entries) => {
        if (controller.signal.aborted) return;
        if (!initializedHistory.current) {
          initializedHistory.current = true;
          if (!selectionRef.current) {
            const selectedEntry = entries?.find(({ package: brandPackage }) =>
              deepEqual(brandPackage.brand, initialActiveBrand.current),
            );
            if (selectedEntry) {
              selectEntry(selectedEntry, false);
            } else {
              selectionRef.current = deepEqual(initialActiveBrand.current, defaultBrandContext)
                ? BUILT_IN_BRAND_VALUE
                : "active";
            }
          }
        }
        setHistoryLoaded(true);
        const active = await client.brandRuns({ signal: controller.signal });
        if (controller.signal.aborted) return;
        for (const run of active) {
          const runController = new AbortController();
          runControllers.current.set(run.id, runController);
          void observeRun(run, runController);
        }
      })
      .catch((cause: unknown) => {
        if (!controller.signal.aborted) setStartError(errorMessage(cause));
      });
    return () => {
      controller.abort();
      for (const runController of runControllers.current.values()) runController.abort();
      runControllers.current.clear();
    };
  }, [client, observeRun, refreshHistory, selectBuiltInBrand]);

  const saveChanges = async () => {
    if (!selectedEntry || saving) return;
    setSaving(true);
    setSaveError(undefined);
    try {
      const entry = await client.updateBrandHistory({ id: selectedEntry.id, brand: activeBrand });
      setHistory((entries) => entries.map((item) => (item.id === entry.id ? entry : item)));
    } catch (cause) {
      setSaveError(errorMessage(cause));
    } finally {
      setSaving(false);
    }
  };

  const repairIcon = async (mode: RepairBrandIconRequest["mode"]) => {
    if (!selectedEntry || repairingIcon) return;
    const selectedId = selectedEntry.id;
    setRepairingIcon(mode);
    setRepairIconError(undefined);
    try {
      const entry = await client.repairBrandIcon({ id: selectedId, mode });
      setHistory((entries) => entries.map((item) => (item.id === entry.id ? entry : item)));
      if (selectionRef.current === historyValue(selectedId)) onApply(entry.package.brand);
    } catch (cause) {
      setRepairIconError(errorMessage(cause));
    } finally {
      setRepairingIcon(undefined);
    }
  };

  const selectObservedRun = useCallback(
    (runId: string) => {
      const observed = runs[runId];
      if (!observed) return;
      const { snapshot } = observed;
      selectionRef.current = runValue(runId);
      setSelectedRunId(runId);
      setSelectedHistory(snapshot.request.historyId ?? "");
      setName(snapshot.request.name ?? "");
      setWebsite(snapshot.request.website ?? "");
      setBrief(snapshot.request.prompt ?? "");
      setComposerMode(undefined);
      setStartError(undefined);
      setSaveError(undefined);
      setDeleteError(undefined);
      setConfirmDeleteId(undefined);
      const existing = history.find((entry) => entry.id === snapshot.request.historyId);
      const generatedPackage = runPackage(snapshot) ?? existing?.package;
      if (generatedPackage) onApply(generatedPackage.brand);
    },
    [history, onApply, runs],
  );

  const generate = async (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (starting) return;
    const input = BrandGenerationRequestSchema.safeParse({
      ...(selectedEntry ? { historyId: selectedEntry.id } : {}),
      ...(name.trim() ? { name: name.trim() } : {}),
      ...(website.trim() ? { website: website.trim() } : {}),
      ...(brief.trim() ? { prompt: brief.trim() } : {}),
    });
    if (!input.success) {
      setStartError(input.error.issues.map((issue) => issue.message).join(" "));
      return;
    }
    setStarting(true);
    setStartError(undefined);
    try {
      const run = await client.startBrandRun(input.data);
      const controller = new AbortController();
      runControllers.current.set(run.id, controller);
      selectionRef.current = runValue(run.id);
      setSelectedRunId(run.id);
      setSelectedHistory(run.request.historyId ?? "");
      setComposerMode(undefined);
      setRuns((current) => ({
        ...current,
        [run.id]: { snapshot: run, connected: true },
      }));
      void observeRun(run, controller);
    } catch (cause) {
      setStartError(errorMessage(cause));
    } finally {
      setStarting(false);
    }
  };

  const deleteSelected = async () => {
    if (!selectedEntry || deleting) return;
    if (confirmDeleteId !== selectedEntry.id) {
      setConfirmDeleteId(selectedEntry.id);
      return;
    }
    setDeleting(true);
    setDeleteError(undefined);
    const deletedSelection = selectionRef.current;
    try {
      const entries = await client.deleteBrandHistory({ id: selectedEntry.id });
      setHistory(entries);
      if (selectionRef.current === deletedSelection) {
        if (entries[0]) selectEntry(entries[0]);
        else selectBuiltInBrand();
      }
    } catch (cause) {
      setDeleteError(errorMessage(cause));
    } finally {
      setDeleting(false);
      setConfirmDeleteId(undefined);
    }
  };

  return (
    <section className="brand-generator text-foreground" aria-labelledby={`${componentId}-title`}>
      <header className="brand-studio-toolbar">
        <h1 id={`${componentId}-title`} className="sr-only">
          Brand studio
        </h1>
        <div className="brand-studio-actions">
          <Select
            value={
              historyLoaded
                ? selectedRunId
                  ? runValue(selectedRunId)
                  : selectedHistory
                    ? historyValue(selectedHistory)
                    : builtInSelected
                      ? BUILT_IN_BRAND_VALUE
                      : ""
                : "loading"
            }
            disabled={!historyLoaded}
            onOpenChange={(open) => {
              // Chat can save brands while this page is open.
              if (open) void refreshHistory();
            }}
            onValueChange={(value) => {
              if (value === BUILT_IN_BRAND_VALUE) {
                selectBuiltInBrand();
                return;
              }
              if (value.startsWith("run:")) {
                selectObservedRun(value.slice(4));
                return;
              }
              const entry = history.find((item) => historyValue(item.id) === value);
              selectEntry(entry);
            }}
          >
            <SelectTrigger className="brand-history-select" aria-label="Brand">
              <SelectValue placeholder="New brand" />
            </SelectTrigger>
            <SelectContent>
              {!historyLoaded ? <SelectItem value="loading">Loading brands…</SelectItem> : null}
              {historyLoaded ? (
                <SelectItem value={BUILT_IN_BRAND_VALUE}>dbx tools</SelectItem>
              ) : null}
              {visibleRuns.map(({ snapshot }) => (
                <SelectItem key={runValue(snapshot.id)} value={runValue(snapshot.id)}>
                  <span className="flex min-w-0 items-center gap-2">
                    {snapshot.status === "running" ? (
                      <LoaderCircle className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
                    ) : null}
                    <span className="truncate">
                      {snapshot.request.name ?? "Brand request"}
                      {snapshot.status === "running" ? " · Generating" : ` · ${snapshot.status}`}
                    </span>
                  </span>
                </SelectItem>
              ))}
              {history.map((entry) => (
                <SelectItem key={historyValue(entry.id)} value={historyValue(entry.id)}>
                  {entry.package.brand.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <IconTooltipButton
            tooltip="New brand"
            variant="outline"
            className="brand-toolbar-action"
            onClick={() => selectEntry(undefined)}
          >
            <Plus className="size-4" aria-hidden="true" />
          </IconTooltipButton>
          <IconTooltipButton
            tooltip="Update brand"
            variant="outline"
            className="brand-toolbar-action"
            disabled={!selectedEntry || selectedBrandUpdating}
            onClick={() => {
              selectionRef.current = historyValue(selectedEntry!.id);
              setSelectedRunId("");
              setSelectedHistory(selectedEntry!.id);
              setName(activeBrand.name);
              setWebsite(activeBrand.links.website);
              setComposerMode("update");
            }}
          >
            <Pencil className="size-4" aria-hidden="true" />
          </IconTooltipButton>
          <IconTooltipButton
            tooltip={deleteActionLabel}
            variant={confirmingDelete || deleting ? "destructive" : "outline"}
            className="brand-toolbar-action"
            disabled={!selectedEntry || deleting || selectedBrandUpdating}
            aria-label={deleteActionLabel}
            onBlur={() => setConfirmDeleteId(undefined)}
            onClick={() => void deleteSelected()}
          >
            {deleting ? (
              <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
            ) : confirmingDelete ? (
              <Check className="size-4" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
          </IconTooltipButton>
        </div>
      </header>
      {deleteError ? (
        <p className="text-sm text-destructive" role="alert">
          Could not delete brand: {deleteError}
        </p>
      ) : null}
      {historyLoaded && (composerMode || (showingRun && running)) ? (
        <div
          className={showingRun && running ? "brand-running-request" : "brand-research-composer"}
          aria-label="Brand generation controls"
        >
          {showingRun && running && selectedRun ? (
            <div className="brand-submitted-request" aria-label="Submitted request">
              <div className="min-w-0 flex-1">
                {selectedRun.request.website || selectedRun.request.prompt ? (
                  <details className="brand-request-details">
                    <summary>
                      <span className="truncate">
                        {selectedRun.request.name ?? "Request details"}
                      </span>
                      <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
                    </summary>
                    {selectedRun.request.website ? <p>{selectedRun.request.website}</p> : null}
                    {selectedRun.request.prompt ? <p>{selectedRun.request.prompt}</p> : null}
                  </details>
                ) : (
                  <p className="truncate text-sm">{selectedRun.request.name}</p>
                )}
              </div>
              <Button
                type="button"
                variant="ghost"
                className="brand-touch-target"
                aria-label="Cancel generation"
                onClick={async () => {
                  try {
                    const cancelled = await client.cancelBrandRun(selectedRun.id);
                    runControllers.current.get(selectedRun.id)?.abort();
                    runControllers.current.delete(selectedRun.id);
                    setRuns((current) => ({
                      ...current,
                      [selectedRun.id]: {
                        snapshot: cancelled,
                        connected: true,
                      },
                    }));
                  } catch (cause) {
                    setRuns((current) => {
                      const observed = current[selectedRun.id];
                      return observed
                        ? {
                            ...current,
                            [selectedRun.id]: {
                              ...observed,
                              error: `Could not cancel generation: ${errorMessage(cause)}`,
                            },
                          }
                        : current;
                    });
                  }
                }}
              >
                Cancel
              </Button>
            </div>
          ) : (
            <>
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
                    disabled={starting || (!name.trim() && !brief.trim())}
                  >
                    {starting ? "Starting…" : composerMode === "update" ? "Update" : "Generate"}{" "}
                    <ArrowRight className="size-4" aria-hidden="true" />
                  </Button>
                  {composerMode === "update" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="brand-touch-target"
                      onClick={() => setComposerMode(undefined)}
                    >
                      Cancel
                    </Button>
                  ) : null}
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
              {startError ? (
                <p className="mt-2 text-sm text-destructive" role="alert">
                  Could not start generation: {startError}
                </p>
              ) : null}
              {editor ? (
                <details className="brand-theme-editor">
                  <summary className="cursor-pointer text-sm font-medium">
                    Colors, fonts & artwork
                  </summary>
                  <div className="space-y-4 pt-4">
                    {editor}
                    {selectedEntry ? (
                      <div className="brand-save-row">
                        <span className="min-w-0 truncate text-sm text-muted-foreground">
                          {selectedEntry.package.brand.name}
                          {changed ? " · Unsaved changes" : ""}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          className="brand-touch-target"
                          disabled={!changed || saving}
                          onClick={() => void saveChanges()}
                        >
                          {saving ? "Saving…" : "Save changes"}
                        </Button>
                      </div>
                    ) : null}
                    {saveError ? (
                      <p className="text-sm text-destructive" role="alert">
                        Could not save brand changes: {saveError}
                      </p>
                    ) : null}
                  </div>
                </details>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {showingRun || selectedEntry?.events?.length ? (
        <BrandGenerationActivity
          key={selectedRunId || selectedHistory || "new"}
          events={showingRun ? selectedActivity : (selectedEntry?.events ?? [])}
          status={showingRun ? selectedRun!.status : "complete"}
          connected={!showingRun || (selectedObservedRun?.connected ?? true)}
          error={showingRun ? selectedObservedRun?.error : undefined}
          presentation="compact"
        />
      ) : selectedEntry ? (
        <details className="brand-build-history">
          <summary>
            Build process{" "}
            <time dateTime={selectedEntry.generatedAt}>
              {new Date(selectedEntry.generatedAt).toLocaleDateString()}
            </time>
            <ChevronDown className="size-4 shrink-0" aria-hidden="true" />
          </summary>
          <div className="space-y-2 pb-3 text-sm text-muted-foreground">
            <p>{selectedEntry.request.name}</p>
            {selectedEntry.request.website ? (
              <p className="[overflow-wrap:anywhere]">{selectedEntry.request.website}</p>
            ) : null}
            {selectedEntry.request.prompt ? <p>{selectedEntry.request.prompt}</p> : null}
            <p>{selectedEntry.package.sources.length} research sources</p>
            <p>Detailed events were not retained for this build.</p>
          </div>
        </details>
      ) : null}
      {historyError ? (
        <div className="space-y-2 px-4 text-sm text-muted-foreground" role="alert">
          <p>Could not load saved brands: {historyError}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => void refreshHistory()}>
            Retry saved brands
          </Button>
        </div>
      ) : null}
      {previewBrand ? (
        <BrandPackagePreview
          brand={previewBrand}
          brandPackage={generated}
          pending={showingRun && running && Boolean(selectedEntry)}
          onRepairIcon={selectedEntry && !showingRun ? repairIcon : undefined}
          repairingIcon={repairingIcon}
          repairIconError={repairIconError}
        >
          {children}
        </BrandPackagePreview>
      ) : null}
    </section>
  );
}
