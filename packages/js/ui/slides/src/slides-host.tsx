import { Button } from "@databricks/appkit-ui/react";
import { MaximizeIcon, MinimizeIcon, RefreshCwIcon } from "lucide-react";
import { SlidesDeckPicker } from "./slides-deck-picker.tsx";
import { SlidesFrame } from "./slides-frame.tsx";
import { SlidesProvider, type SlidesProviderProps, useSlides } from "./slides-provider.tsx";

/** Host-controlled selection keeps routing outside the external slides application. */
export type SlidesHostProps = Omit<SlidesProviderProps, "children">;

/**
 * Complete slides surface: the deck picker above the native editor on desktop and the
 * native viewer on mobile. Compose {@link SlidesProvider}, {@link SlidesDeckPicker}, and
 * {@link SlidesFrame} directly to place the picker in the page's own header.
 */
export function SlidesHost(props: SlidesHostProps) {
  return (
    <SlidesProvider {...props}>
      <SlidesHostLayout />
    </SlidesProvider>
  );
}

function SlidesHostLayout() {
  const slides = useSlides();
  const { expanded, mobile, loading, hostFileActions, frame } = slides;
  const compact = mobile || expanded;
  const header = !loading && !frame.failure && (hostFileActions || compact);

  return (
    <main
      className={`flex min-h-0 min-w-0 flex-col gap-3 p-3${expanded ? " fixed inset-0 z-50 h-dvh bg-background" : " relative h-full"}`}
    >
      {header ? (
        <header className="flex shrink-0 items-center gap-2">
          <SlidesDeckPicker className="min-w-0 flex-1" />
          {compact ? (
            <>
              <Button
                variant="ghost"
                size="icon"
                aria-label={expanded ? "Close expanded slides" : "Expand slides"}
                className="size-11 shrink-0"
                onClick={() => slides.setExpanded(!expanded)}
              >
                {expanded ? (
                  <MinimizeIcon className="size-4" />
                ) : (
                  <MaximizeIcon className="size-4" />
                )}
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Refresh slides"
                disabled={loading}
                className="size-11 shrink-0"
                onClick={slides.reload}
              >
                <RefreshCwIcon className="size-4" />
              </Button>
            </>
          ) : null}
        </header>
      ) : null}
      <SlidesFrame />
    </main>
  );
}
