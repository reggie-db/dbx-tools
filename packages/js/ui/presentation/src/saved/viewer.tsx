import {
  Alert,
  AlertDescription,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  usePluginClientConfig,
} from "@databricks/appkit-ui/react";
import {
  PRESENTATION_PLUGIN_NAME,
  PresentationClientConfigSchema,
  SavedPresentationsSchema,
  presentationFileUrl,
  presentationListUrl,
  type SavedPresentation,
} from "@dbx-tools/shared-presentation";
import { DownloadIcon, ExternalLinkIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** Host-controlled selection keeps routing outside the reusable presentation viewer. */
export interface SavedPresentationsProps {
  /** Saved presentation identifier selected by a host route or other application state. */
  readonly presentationId?: string;
  /** Notify the host when a different saved presentation is selected. */
  readonly onPresentationChange?: (id: string) => void;
}

/** Mobile-friendly native viewer with saved-deck selection and PDF export. */
export function SavedPresentations({
  presentationId,
  onPresentationChange,
}: SavedPresentationsProps) {
  const config = PresentationClientConfigSchema.parse(
    usePluginClientConfig<unknown>(PRESENTATION_PLUGIN_NAME),
  );
  const [localId, setLocalId] = useState<string>();
  const requestedId = presentationId ?? localId ?? config.defaultPresentationId;
  const [saved, setSaved] = useState<SavedPresentation[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  const [viewerRefresh, setViewerRefresh] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string>();
  const downloadUrl = useRef<string | undefined>(undefined);
  const selected = saved.find((presentation) => presentation.id === requestedId);

  useEffect(
    () => () => {
      if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
    },
    [],
  );

  useEffect(() => setExportError(undefined), [requestedId]);

  const exportPdf = async (): Promise<void> => {
    if (!selected) return;
    setExporting(true);
    setExportError(undefined);
    try {
      const response = await fetch(
        presentationFileUrl(selected.id, "pdf", config.basePath, selected.revision),
        { credentials: "include" },
      );
      if (!response.ok || !response.headers.get("content-type")?.includes("application/pdf")) {
        throw new Error("Could not export this presentation. Please try again.");
      }
      if (downloadUrl.current) URL.revokeObjectURL(downloadUrl.current);
      downloadUrl.current = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = downloadUrl.current;
      link.download = `${selected.id}.pdf`;
      document.body.append(link);
      link.click();
      link.remove();
    } catch (error) {
      setExportError(error instanceof Error ? error.message : "PDF export failed.");
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setLoadError(undefined);
    fetch(presentationListUrl(config.basePath), {
      signal: controller.signal,
      credentials: "include",
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Could not load saved presentations (${response.status}).`);
        }
        return SavedPresentationsSchema.parse(await response.json());
      })
      .then((presentations) => {
        setSaved(presentations);
        setViewerRefresh((value) => value + 1);
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(
            error instanceof Error ? error.message : "Could not load saved presentations.",
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [config.basePath, refresh]);

  const viewerUrl = selected
    ? presentationFileUrl(selected.id, "html", config.basePath, selected.revision)
    : undefined;

  return (
    <main className="flex h-full min-h-0 min-w-0 flex-col gap-3 p-3">
      <header className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Select
            value={selected?.id ?? ""}
            disabled={loading || exporting || saved.length === 0}
            onValueChange={(id) => {
              setLocalId(id);
              onPresentationChange?.(id);
            }}
          >
            <SelectTrigger
              aria-label="Saved presentation"
              className="h-11 min-w-0 flex-1 text-base"
            >
              <SelectValue
                placeholder={loading ? "Loading presentations..." : "Choose a presentation"}
              />
            </SelectTrigger>
            <SelectContent>
              {saved.map((presentation) => (
                <SelectItem key={presentation.id} value={presentation.id}>
                  {saved.some(
                    (other) => other.id !== presentation.id && other.title === presentation.title,
                  )
                    ? `${presentation.title} (${presentation.id})`
                    : presentation.title}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Refresh saved presentations"
            disabled={loading}
            className="size-11 shrink-0"
            onClick={() => setRefresh((value) => value + 1)}
          >
            <RefreshCwIcon className="size-4" />
          </Button>
        </div>
        {selected && viewerUrl ? (
          <div className="flex shrink-0 gap-2">
            <Button asChild variant="outline" className="h-11 flex-1 sm:flex-none">
              <a href={viewerUrl} target="_blank" rel="noreferrer">
                <ExternalLinkIcon className="size-4" />
                Open
              </a>
            </Button>
            <Button
              className="h-11 flex-1 sm:flex-none"
              disabled={exporting}
              aria-busy={exporting}
              onClick={() => void exportPdf()}
            >
              <DownloadIcon className="size-4" />
              {exporting ? "Exporting PDF..." : "Export PDF"}
            </Button>
          </div>
        ) : null}
      </header>
      {loadError || exportError || (!loading && !selected) ? (
        <Alert variant={loadError || exportError || saved.length > 0 ? "destructive" : "default"}>
          <AlertDescription>
            {loadError ??
              exportError ??
              (saved.length > 0
                ? "This presentation was not found. Choose a saved presentation."
                : "No saved presentations yet.")}
          </AlertDescription>
        </Alert>
      ) : null}
      {selected && viewerUrl && !loadError ? (
        <>
          <p className="shrink-0 text-xs text-muted-foreground">
            {selected.slides} slides · Revision {selected.revision}
          </p>
          <iframe
            key={`${viewerUrl}-${viewerRefresh}`}
            title={selected.title}
            src={viewerUrl}
            sandbox="allow-scripts allow-downloads"
            className="min-h-0 w-full flex-1 rounded-md border border-border bg-background"
          />
        </>
      ) : null}
    </main>
  );
}
