import { Alert, AlertDescription, Button, Spinner, cn } from "@databricks/appkit-ui/react";
import { useSlides } from "./slides-provider.tsx";

/** Props for {@link SlidesFrame}. */
export interface SlidesFrameProps {
  /** Class merged onto the frame region. */
  className?: string;
}

/**
 * The embedded editor or viewer for the open deck, with loading, empty, missing-deck, and
 * failure states. Fills its parent, so give the parent a height.
 */
export function SlidesFrame({ className }: SlidesFrameProps) {
  const slides = useSlides();
  const { frame, selected, decks, loading, missing } = slides;
  const failure = frame.failure;
  const empty = !loading && decks.length === 0 && !failure;
  const busy = !failure && !missing && !frame.ready && (loading || decks.length > 0);

  return (
    <div className={cn("relative flex min-h-0 flex-1 flex-col gap-3", className)} aria-busy={busy}>
      {busy ? (
        <div
          role="status"
          className="absolute inset-0 flex items-center justify-center gap-2 text-muted-foreground"
        >
          <Spinner aria-hidden="true" className="size-5 motion-reduce:animate-none" />
          <span>Loading slides...</span>
        </div>
      ) : null}
      {failure || missing || empty ? (
        <Alert variant={failure || missing ? "destructive" : "default"}>
          <AlertDescription>
            {failure ?? (missing ? "This deck was not found." : "No slides are available.")}
            {failure ? (
              <Button
                variant="outline"
                onClick={() => {
                  frame.clearFailure();
                  slides.reload();
                }}
              >
                Retry
              </Button>
            ) : missing && slides.canOpenDefault ? (
              <Button variant="outline" onClick={slides.openDefault}>
                Open default deck
              </Button>
            ) : empty && slides.hostFileActions ? (
              <Button variant="outline" onClick={() => void slides.create("Untitled presentation")}>
                New presentation
              </Button>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      {!loading && selected && frame.url && !failure ? (
        <iframe
          ref={frame.ref}
          key={frame.key}
          title={selected.title}
          src={frame.url}
          onLoad={frame.onLoad}
          onError={frame.onError}
          aria-hidden={!frame.ready}
          tabIndex={frame.ready ? undefined : -1}
          allow="fullscreen; clipboard-read; clipboard-write"
          className={cn(
            "min-h-0 w-full flex-1 rounded-md border border-border bg-background",
            !frame.ready && "invisible",
          )}
        />
      ) : null}
    </div>
  );
}
