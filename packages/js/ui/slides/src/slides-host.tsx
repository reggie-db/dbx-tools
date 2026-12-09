import {
  Alert,
  AlertDescription,
  Button,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
  usePluginClientConfig,
} from "@databricks/appkit-ui/react";
import {
  SLIDES_PLUGIN_NAME,
  SlidesClientConfigSchema,
  SlidesDecksSchema,
  SlidesFullscreenMessageSchema,
  slidesDeckListUrl,
  slidesFrameUrl,
  type SlidesDeck,
  type SlidesFrameMode,
} from "@dbx-tools/shared-slides";
import { MaximizeIcon, MinimizeIcon, RefreshCwIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

const MOBILE_VIEWER_QUERY = "(max-width: 767px)";

/** Host-controlled selection keeps routing outside the external slides application. */
export interface SlidesHostProps {
  /** Deck identifier selected by the host route or other application state. */
  readonly deckId?: string;
  /** Notify the host when a different deck is selected. */
  readonly onDeckChange?: (id: string) => void;
}

/** Mobile always uses the native viewer; wider screens use the native editor. */
export function slidesFrameMode(mobile: boolean): SlidesFrameMode {
  return mobile ? "viewer" : "editor";
}

/** Use the native editor on desktop and a deck selector with the native viewer on mobile. */
export function SlidesHost({ deckId, onDeckChange }: SlidesHostProps) {
  const config = SlidesClientConfigSchema.parse(usePluginClientConfig<unknown>(SLIDES_PLUGIN_NAME));
  const mobile = useMobileViewer();
  const [localId, setLocalId] = useState<string>();
  const [decks, setDecks] = useState<SlidesDeck[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  const [loadedFrame, setLoadedFrame] = useState<string>();
  const [frameError, setFrameError] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const requestedId = deckId ?? localId ?? config.defaultDeckId;
  const selected =
    decks.find((deck) => deck.id === requestedId) ??
    (requestedId === undefined ? decks[0] : undefined);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);
    fetch(slidesDeckListUrl(config.basePath), {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json" },
      body: "{}",
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) {
          throw new Error(`Could not load slides (${response.status}).`);
        }
        return SlidesDecksSchema.parse(await response.json());
      })
      .then(setDecks)
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) {
          setError(reason instanceof Error ? reason.message : "Could not load slides.");
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [config.basePath, refresh]);

  const mode = slidesFrameMode(mobile);
  const frameUrl = selected ? slidesFrameUrl(config.serviceUrl, selected.id, mode) : undefined;
  const frameKey = `${refresh}:${mode}:${frameUrl}`;
  const ready = !loading && frameUrl !== undefined && loadedFrame === frameKey;
  const failure = error ?? frameError;
  const missing = !loading && requestedId !== undefined && decks.length > 0 && !selected;

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (
        event.source !== frameRef.current?.contentWindow ||
        event.origin !== new URL(config.serviceUrl, window.location.href).origin ||
        !SlidesFullscreenMessageSchema.safeParse(event.data).success
      ) {
        return;
      }
      setExpanded((value) => !value);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [config.serviceUrl]);

  useEffect(() => {
    if (!expanded) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", escape);
    const frameWindow = frameRef.current?.contentWindow;
    // Managed frames share the application origin. External frames use the close control.
    let removeFrameListener = () => {};
    try {
      frameWindow?.addEventListener("keydown", escape);
      removeFrameListener = () => frameWindow?.removeEventListener("keydown", escape);
    } catch {
      /* Cross-origin frame. */
    }
    return () => {
      window.removeEventListener("keydown", escape);
      removeFrameListener();
    };
  }, [expanded]);

  return (
    <main
      className={`flex min-h-0 min-w-0 flex-col gap-3 p-3${expanded ? " fixed inset-0 z-50 h-dvh bg-background" : " relative h-full"}`}
      aria-busy={!failure && !missing && !ready && (loading || decks.length > 0)}
    >
      {!failure && !missing && !ready && (loading || decks.length > 0) ? (
        <div
          role="status"
          className="absolute inset-0 flex items-center justify-center gap-2 text-muted-foreground"
        >
          <Spinner aria-hidden="true" className="size-5 motion-reduce:animate-none" />
          <span>Loading slides...</span>
        </div>
      ) : null}
      {(mobile || expanded) && ready && !failure ? (
        <header className="flex shrink-0 items-center gap-2">
          <Select
            value={selected?.id ?? ""}
            disabled={loading || decks.length === 0}
            onValueChange={(id) => {
              setLocalId(id);
              onDeckChange?.(id);
            }}
          >
            <SelectTrigger aria-label="Slides" className="h-11 min-w-0 flex-1 text-base">
              <SelectValue placeholder={loading ? "Loading slides..." : "Choose a deck"} />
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
            aria-label={expanded ? "Close expanded slides" : "Expand slides"}
            className="size-11 shrink-0"
            onClick={() => setExpanded((value) => !value)}
          >
            {expanded ? <MinimizeIcon className="size-4" /> : <MaximizeIcon className="size-4" />}
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Refresh slides"
            disabled={loading}
            className="size-11 shrink-0"
            onClick={() => setRefresh((value) => value + 1)}
          >
            <RefreshCwIcon className="size-4" />
          </Button>
        </header>
      ) : null}
      {failure || missing || (!loading && decks.length === 0) ? (
        <Alert variant={failure || missing ? "destructive" : "default"}>
          <AlertDescription>
            {failure ?? (missing ? "This deck was not found." : "No slides are available.")}
            {failure ? (
              <Button
                variant="outline"
                onClick={() => {
                  setFrameError(undefined);
                  setRefresh((value) => value + 1);
                }}
              >
                Retry
              </Button>
            ) : missing && (deckId === undefined || onDeckChange) ? (
              <Button
                variant="outline"
                onClick={() => {
                  setLocalId(decks[0]!.id);
                  onDeckChange?.(decks[0]!.id);
                }}
              >
                Open default deck
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      {!loading && selected && frameUrl && !failure ? (
        <iframe
          ref={frameRef}
          key={frameKey}
          title={selected.title}
          src={frameUrl}
          onLoad={() => setLoadedFrame(frameKey)}
          onError={() => setFrameError("Could not load the slides frame.")}
          aria-hidden={!ready}
          tabIndex={ready ? undefined : -1}
          allow="fullscreen; clipboard-read; clipboard-write"
          className={`min-h-0 w-full flex-1 rounded-md border border-border bg-background${ready ? "" : " invisible"}`}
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
