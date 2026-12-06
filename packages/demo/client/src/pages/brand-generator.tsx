import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from "@databricks/appkit-ui/react";
import { defaultBrandContext, errorMessage, type BrandContext } from "@dbx-tools/shared-core";
import {
  BrandGenerationRequestSchema,
  type BrandGenerationProgressEvent,
  type BrandGenerationRequest,
  type BrandGenerationRun,
  type BrandHistoryEntry,
  type BrandPackage,
  type GeneratorPluginClient,
} from "@dbx-tools/shared-generator";
import { ArrowRight, ChevronDown, Ellipsis, SlidersHorizontal, Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { BrandGenerationActivity } from "./brand-generation-activity.tsx";
import { BrandPackagePreview } from "./brand-package-preview.tsx";
import "./brand-generator.css";

interface BrandGeneratorProps {
  client: GeneratorPluginClient;
  activeBrand: BrandContext;
  onApply: (brand: BrandContext) => void;
  editor?: ReactNode;
}

const matchesBrandRequest = (entry: BrandHistoryEntry, request: BrandGenerationRequest) =>
  entry.id === request.historyId ||
  (entry.request.name === request.name &&
    (!entry.request.website || entry.request.website === request.website) &&
    entry.request.prompt === request.prompt);

export function BrandGenerator({ client, activeBrand, onApply, editor }: BrandGeneratorProps) {
  const componentId = useId();
  const [composerMode, setComposerMode] = useState<"new" | "update">();
  const [name, setName] = useState("");
  const [website, setWebsite] = useState("");
  const [brief, setBrief] = useState("");
  const [request, setRequest] = useState<BrandGenerationRequest>();
  const [activity, setActivity] = useState<BrandGenerationProgressEvent[]>([]);
  const [status, setStatus] = useState<BrandGenerationRun["status"] | "idle">("idle");
  const [error, setError] = useState<string>();
  const [connected, setConnected] = useState(true);
  const [draftPackage, setDraftPackage] = useState<BrandPackage>();
  const [history, setHistory] = useState<BrandHistoryEntry[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [historyError, setHistoryError] = useState<string>();
  const [selectedHistory, setSelectedHistory] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string>();
  const [confirmDeleteId, setConfirmDeleteId] = useState<string>();
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();
  const [activitySelectionVersion, setActivitySelectionVersion] = useState<number>();
  const selectionVersion = useRef(0);
  const initializedHistory = useRef(false);
  const initialBrandName = useRef(activeBrand.name);
  const abortRef = useRef<AbortController | undefined>(undefined);
  const runIdRef = useRef<string | undefined>(undefined);
  const historyAbortRef = useRef<AbortController | undefined>(undefined);
  const running = status === "running";
  const selectedEntry = history.find((entry) => entry.id === selectedHistory);
  const showingRun =
    activitySelectionVersion === selectionVersion.current ||
    Boolean(selectedEntry && request && matchesBrandRequest(selectedEntry, request));
  const generated = selectedEntry?.package ?? draftPackage;
  const changed = Boolean(
    generated && JSON.stringify(generated.brand) !== JSON.stringify(activeBrand),
  );

  const selectEntry = useCallback(
    (entry: BrandHistoryEntry | undefined) => {
      selectionVersion.current += 1;
      setSelectedHistory(entry?.id ?? "");
      setName(entry ? (entry.request.name ?? entry.package.brand.name) : "");
      setWebsite(entry ? (entry.request.website ?? entry.package.brand.links.website) : "");
      setBrief(entry?.request.prompt ?? "");
      setSaveError(undefined);
      setDeleteError(undefined);
      setConfirmDeleteId(undefined);
      setDraftPackage(undefined);
      setComposerMode(entry ? undefined : "new");
      if (entry) onApply(entry.package.brand);
    },
    [onApply],
  );

  const refreshHistory = useCallback(async () => {
    historyAbortRef.current?.abort();
    const controller = new AbortController();
    historyAbortRef.current = controller;
    try {
      const entries = await client.brandHistory({ signal: controller.signal });
      if (!controller.signal.aborted) {
        setHistory(entries);
        setHistoryError(undefined);
        return entries;
      }
    } catch (cause) {
      if (!controller.signal.aborted) setHistoryError(errorMessage(cause));
    }
    return undefined;
  }, [client]);

  const observeRun = useCallback(
    async (
      initial: BrandGenerationRun,
      controller: AbortController,
      observedSelectionVersion?: number,
    ) => {
      runIdRef.current = initial.id;
      setRequest(initial.request);
      setActivitySelectionVersion(observedSelectionVersion);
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
          if (
            event.type === "result" &&
            observedSelectionVersion !== undefined &&
            selectionVersion.current === observedSelectionVersion
          ) {
            setDraftPackage(event.package);
            onApply(event.package.brand);
          }
        }
        setStatus(run.status);
        if (run.status === "complete") {
          const entries = await refreshHistory();
          if (
            entries &&
            observedSelectionVersion !== undefined &&
            selectionVersion.current === observedSelectionVersion
          ) {
            const entry = entries.find((item) => matchesBrandRequest(item, run.request));
            if (entry) selectEntry(entry);
          }
        }
      }
    },
    [client, refreshHistory, selectEntry, onApply],
  );

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    void refreshHistory()
      .then(async (entries) => {
        if (controller.signal.aborted) return;
        let initialEntry: BrandHistoryEntry | undefined;
        if (!initializedHistory.current) {
          initializedHistory.current = true;
          if (selectionVersion.current === 0) {
            initialEntry =
              entries?.find((item) => item.package.brand.name === initialBrandName.current) ??
              entries?.[0];
            if (initialEntry) selectEntry(initialEntry);
            else setComposerMode("new");
          }
        }
        setHistoryLoaded(true);
        const resumedSelectionVersion = selectionVersion.current;
        const run = await client.brandRun({ signal: controller.signal });
        if (run && !controller.signal.aborted) {
          const matchesSelection =
            selectionVersion.current === resumedSelectionVersion &&
            (initialEntry
              ? matchesBrandRequest(initialEntry, run.request)
              : selectionVersion.current === 0);
          await observeRun(run, controller, matchesSelection ? resumedSelectionVersion : undefined);
        }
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
  }, [client, observeRun, refreshHistory, selectEntry]);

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

  const generate = async (event?: React.FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    if (abortRef.current) return;
    setActivitySelectionVersion(selectionVersion.current);
    const input = BrandGenerationRequestSchema.safeParse({
      ...(selectedEntry ? { historyId: selectedEntry.id } : {}),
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
    const generatedSelectionVersion = selectionVersion.current;
    try {
      const run = await client.startBrandRun(input.data, { signal: controller.signal });
      if (!controller.signal.aborted) {
        await observeRun(run, controller, generatedSelectionVersion);
      }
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

  const deleteSelected = async () => {
    if (!selectedEntry || deleting) return;
    if (confirmDeleteId !== selectedEntry.id) {
      setConfirmDeleteId(selectedEntry.id);
      return;
    }
    setDeleting(true);
    setDeleteError(undefined);
    const deletedSelectionVersion = selectionVersion.current;
    try {
      const entries = await client.deleteBrandHistory({ id: selectedEntry.id });
      setHistory(entries);
      if (selectionVersion.current === deletedSelectionVersion) {
        selectEntry(entries[0]);
        if (!entries.length) onApply(defaultBrandContext);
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
            value={historyLoaded ? selectedHistory : "loading"}
            disabled={!historyLoaded || history.length === 0}
            onValueChange={(value) => {
              const entry = history.find((item) => item.id === value);
              selectEntry(entry);
            }}
          >
            <SelectTrigger className="brand-history-select" aria-label="Brand">
              <SelectValue placeholder="New brand" />
            </SelectTrigger>
            <SelectContent>
              {!historyLoaded ? <SelectItem value="loading">Loading brands…</SelectItem> : null}
              {history.map((entry) => (
                <SelectItem key={entry.id} value={entry.id}>
                  {entry.package.brand.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="size-11 shrink-0"
                aria-label="Brand actions"
              >
                <Ellipsis className="size-5" aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                disabled={!selectedEntry || running}
                onSelect={() => {
                  setName(activeBrand.name);
                  setWebsite(activeBrand.links.website);
                  setComposerMode("update");
                }}
              >
                Update brand
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => selectEntry(undefined)}>New brand</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <Button
            type="button"
            variant={confirmDeleteId === selectedHistory ? "destructive" : "ghost"}
            size="icon"
            className="size-11 shrink-0"
            disabled={
              !selectedEntry || deleting || (running && request?.historyId === selectedHistory)
            }
            aria-label={
              confirmDeleteId === selectedHistory ? "Confirm delete brand" : "Delete brand"
            }
            title={
              confirmDeleteId === selectedHistory
                ? "Click again to delete this brand"
                : "Delete brand"
            }
            onBlur={() => setConfirmDeleteId(undefined)}
            onClick={() => void deleteSelected()}
          >
            <Trash2 className="size-4" aria-hidden="true" />
          </Button>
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
          {showingRun && running && request ? (
            <div className="brand-submitted-request" aria-label="Submitted request">
              <div className="min-w-0 flex-1">
                {request.website || request.prompt ? (
                  <details className="brand-request-details">
                    <summary>
                      <span className="truncate">{request.name ?? "Request details"}</span>
                      <ChevronDown className="size-3.5 shrink-0" aria-hidden="true" />
                    </summary>
                    {request.website ? <p>{request.website}</p> : null}
                    {request.prompt ? <p>{request.prompt}</p> : null}
                  </details>
                ) : (
                  <p className="truncate text-sm">{request.name}</p>
                )}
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
                    disabled={running || (!name.trim() && !brief.trim())}
                  >
                    {composerMode === "update" ? "Update" : "Generate"}{" "}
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
          key={selectedHistory || "new"}
          events={showingRun ? activity : (selectedEntry?.events ?? [])}
          status={showingRun ? status : "complete"}
          connected={!showingRun || connected}
          error={showingRun ? error : undefined}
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
      <BrandPackagePreview
        brand={activeBrand}
        brandPackage={generated}
        pending={showingRun && running}
      />
    </section>
  );
}
