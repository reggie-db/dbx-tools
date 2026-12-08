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
  PresentationDecksSchema,
  presentationDeckListUrl,
  presentationFrameUrl,
  type PresentationDeck,
  type PresentationFrameMode,
} from "@dbx-tools/shared-presentation";
import { RefreshCwIcon } from "lucide-react";
import { useEffect, useState } from "react";

const MOBILE_VIEWER_QUERY = "(max-width: 767px)";

/** Host-controlled selection keeps routing outside the external presentation application. */
export interface PresentationHostProps {
  /** Presentation identifier selected by the host route or other application state. */
  readonly presentationId?: string;
  /** Notify the host when a different presentation is selected. */
  readonly onPresentationChange?: (id: string) => void;
}

/** Mobile always uses the native viewer; wider screens use the native editor. */
export function presentationFrameMode(mobile: boolean): PresentationFrameMode {
  return mobile ? "viewer" : "editor";
}

/** Render only an HTTP-backed selector and the owning application's iframe. */
export function PresentationHost({ presentationId, onPresentationChange }: PresentationHostProps) {
  const config = PresentationClientConfigSchema.parse(
    usePluginClientConfig<unknown>(PRESENTATION_PLUGIN_NAME),
  );
  const mobile = useMobileViewer();
  const [localId, setLocalId] = useState<string>();
  const [decks, setDecks] = useState<PresentationDeck[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  const requestedId = presentationId ?? localId ?? config.defaultPresentationId;
  const selected =
    decks.find((deck) => deck.id === requestedId) ??
    (requestedId === undefined ? decks[0] : undefined);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);
    fetch(presentationDeckListUrl(config.basePath), {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: "{}",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Could not load presentations (${response.status}).`);
        }
        return PresentationDecksSchema.parse(await response.json());
      })
      .then(setDecks)
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : "Could not load presentations.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [config.basePath, refresh]);

  const mode = presentationFrameMode(mobile);
  const frameUrl = selected
    ? presentationFrameUrl(config.serviceUrl, selected.id, mode)
    : undefined;
  const missing = !loading && requestedId !== undefined && decks.length > 0 && !selected;

  return (
    <main className="flex h-full min-h-0 min-w-0 flex-col gap-3 p-3">
      <header className="flex shrink-0 items-center gap-2">
        <Select
          value={selected?.id ?? ""}
          disabled={loading || decks.length === 0}
          onValueChange={(id) => {
            setLocalId(id);
            onPresentationChange?.(id);
          }}
        >
          <SelectTrigger aria-label="Presentation" className="h-11 min-w-0 flex-1 text-base">
            <SelectValue
              placeholder={loading ? "Loading presentations..." : "Choose a presentation"}
            />
          </SelectTrigger>
          <SelectContent>
            {decks.map((deck) => (
              <SelectItem key={deck.id} value={deck.id}>
                {decks.some((other) => other.id !== deck.id && other.title === deck.title)
                  ? `${deck.title} (${deck.id})`
                  : deck.title}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Refresh presentations"
          disabled={loading}
          className="size-11 shrink-0"
          onClick={() => setRefresh((value) => value + 1)}
        >
          <RefreshCwIcon className="size-4" />
        </Button>
      </header>
      {error || missing || (!loading && decks.length === 0) ? (
        <Alert variant={error || missing ? "destructive" : "default"}>
          <AlertDescription>
            {error ??
              (missing
                ? "This presentation was not found. Choose another presentation."
                : "No presentations are available.")}
          </AlertDescription>
        </Alert>
      ) : null}
      {selected && frameUrl && !error ? (
        <iframe
          key={`${mode}:${frameUrl}`}
          title={selected.title}
          src={frameUrl}
          allow="fullscreen; clipboard-read; clipboard-write"
          className="min-h-0 w-full flex-1 rounded-md border border-border bg-background"
        />
      ) : null}
    </main>
  );
}

function useMobileViewer(): boolean {
  const [mobile, setMobile] = useState(
    () => typeof window === "undefined" || window.matchMedia(MOBILE_VIEWER_QUERY).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(MOBILE_VIEWER_QUERY);
    const update = (): void => setMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return mobile;
}
