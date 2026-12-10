import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Spinner,
} from "@databricks/appkit-ui/react";
import { IconTooltipButton } from "@dbx-tools/ui/react";
import { DownloadIcon, FileJsonIcon, FileTextIcon } from "lucide-react";
import { useEffect, useState } from "react";
import type { ExportFormat } from "../support/export.ts";

// Shared export affordance: a download button that opens a small menu of
// output formats. Reused for both the whole-conversation export (header,
// labelled) and per-message export (bubble action row, icon-only).

/** Menu entries, in display order. */
const FORMATS: ReadonlyArray<{
  format: ExportFormat;
  label: string;
  Icon: typeof DownloadIcon;
}> = [
  { format: "pdf", label: "PDF", Icon: DownloadIcon },
  { format: "markdown", label: "Markdown", Icon: FileTextIcon },
];

/**
 * Export dropdown. Fires {@link onExport} with the chosen
 * {@link ExportFormat}. `iconOnly` renders a compact icon trigger (used
 * inside message bubbles) with the label surfaced as a tooltip; the
 * default renders an icon + "Export" text button (used in the header).
 * `disabled` renders the trigger inert, for when there is nothing complete
 * to export yet (a thread whose history is still loading).
 */
export const ExportMenu = ({
  onExport,
  iconOnly = false,
  tooltip = "Export",
  disabled = false,
  onExportRawEvents,
  checkRawEventsAvailable,
}: {
  onExport?: (format: ExportFormat) => void;
  iconOnly?: boolean;
  tooltip?: string;
  disabled?: boolean;
  /** Fetch native durable events on demand. Omitted for non-durable turns. */
  onExportRawEvents?: () => void | Promise<void>;
  /** Check replay on menu open; Raw Events stays hidden until confirmed. */
  checkRawEventsAvailable?: (signal: AbortSignal) => Promise<boolean>;
}) => {
  const [rawExportPending, setRawExportPending] = useState(false);
  const [open, setOpen] = useState(false);
  const [rawEventsAvailable, setRawEventsAvailable] = useState<boolean>();
  useEffect(() => {
    if (!open || !onExportRawEvents || !checkRawEventsAvailable) return;
    const controller = new AbortController();
    void checkRawEventsAvailable(controller.signal)
      .catch(() => false)
      .then((available) => {
        if (controller.signal.aborted) return;
        setRawEventsAvailable(available);
        if (!available && !onExport) setOpen(false);
      });
    return () => controller.abort();
  }, [open, onExport, onExportRawEvents, checkRawEventsAvailable]);
  const checkingRawEvents =
    Boolean(onExportRawEvents && checkRawEventsAvailable) && rawEventsAvailable === undefined;
  const showSpinner = rawExportPending || (open && checkingRawEvents);
  const showRawEvents =
    Boolean(onExportRawEvents) && (!checkRawEventsAvailable || rawEventsAvailable === true);
  const trigger = (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="h-7 gap-1 rounded-full px-2.5 text-xs [&_svg]:size-3"
      disabled={disabled || rawExportPending}
      aria-busy={showSpinner}
    >
      {showSpinner ? <Spinner className="size-3" /> : <DownloadIcon className="size-3" />}
      Export
    </Button>
  );

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) setRawEventsAvailable(undefined);
        setOpen(nextOpen);
      }}
    >
      {iconOnly ? (
        <IconTooltipButton
          tooltip={!onExport && rawEventsAvailable === false ? "Raw Events unavailable" : tooltip}
          disabled={disabled || rawExportPending}
          aria-busy={showSpinner}
          wrapButton={(button) => <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>}
        >
          {showSpinner ? <Spinner className="size-3" /> : <DownloadIcon className="size-3" />}
        </IconTooltipButton>
      ) : (
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      )}
      {(onExport || showRawEvents) && (
        <DropdownMenuContent align="end">
          {onExport &&
            FORMATS.map(({ format, label, Icon }) => (
              <DropdownMenuItem key={format} onClick={() => onExport(format)}>
                <Icon className="size-3.5" />
                {label}
              </DropdownMenuItem>
            ))}
          {showRawEvents && onExportRawEvents && (
            <DropdownMenuItem
              onClick={() => {
                setRawExportPending(true);
                void Promise.resolve()
                  .then(onExportRawEvents)
                  .finally(() => setRawExportPending(false));
              }}
            >
              <FileJsonIcon className="size-3.5" />
              Raw Events
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      )}
    </DropdownMenu>
  );
};
