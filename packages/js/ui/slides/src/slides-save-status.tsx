import { Spinner, cn } from "@databricks/appkit-ui/react";
import { CircleAlertIcon } from "lucide-react";
import type { SlidesSaveState } from "./_bridge.ts";
import { useSlides } from "./slides-provider.tsx";

/** Props for {@link SlidesSaveStatus}. */
export interface SlidesSaveStatusProps {
  /** Class merged onto the indicator. */
  className?: string;
}

const LABELS: Record<SlidesSaveState, string> = {
  saved: "Saved",
  saving: "Saving",
  error: "Not saved",
};

/**
 * Save state of the open deck, reported by the embedded editor. Hidden when the frame
 * does not speak the bridge, such as the mobile viewer or a cross-origin service.
 */
export function SlidesSaveStatus({ className }: SlidesSaveStatusProps) {
  const { saveState } = useSlides();
  if (!saveState) return null;
  return (
    <span
      role="status"
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 text-xs",
        saveState === "error" ? "text-destructive" : "text-muted-foreground",
        className,
      )}
    >
      {saveState === "saving" ? (
        <Spinner aria-hidden="true" className="size-3 motion-reduce:animate-none" />
      ) : saveState === "error" ? (
        <CircleAlertIcon aria-hidden="true" className="size-3" />
      ) : (
        <span aria-hidden="true" className="size-1.5 rounded-full bg-current opacity-70" />
      )}
      {LABELS[saveState]}
    </span>
  );
}
