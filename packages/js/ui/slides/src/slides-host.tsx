import { Button } from "@databricks/appkit-ui/react";
import { XIcon } from "lucide-react";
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
  // The expanded view is the slide alone, with one control to leave it. The viewer asks for it.
  const presenting = expanded && !frame.failure;
  const header = !presenting && !loading && !frame.failure && (hostFileActions || mobile);

  return (
    <main
      className={`flex min-h-0 min-w-0 flex-col gap-3${expanded ? " fixed inset-0 z-50 h-dvh bg-background" : " relative h-full"}${presenting ? " [&_iframe]:rounded-none [&_iframe]:border-0" : " p-3"}`}
    >
      {header ? (
        <header className="flex shrink-0 items-center gap-2">
          <SlidesDeckPicker className="min-w-0 flex-1" />
        </header>
      ) : null}
      <SlidesFrame />
      {presenting ? (
        <Button
          variant="secondary"
          size="icon"
          aria-label="Close expanded slides"
          className="absolute top-2 right-2 size-11 rounded-full opacity-70"
          onClick={() => slides.setExpanded(false)}
        >
          <XIcon className="size-4" />
        </Button>
      ) : null}
    </main>
  );
}
