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
import { useState } from "react";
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
}: {
  onExport: (format: ExportFormat) => void;
  iconOnly?: boolean;
  tooltip?: string;
  disabled?: boolean;
  /** Fetch native durable events on demand. Omitted for non-durable turns. */
  onExportRawEvents?: () => void | Promise<void>;
}) => {
  const [rawExportPending, setRawExportPending] = useState(false);
  const trigger = (
    <Button
      type="button"
      size="sm"
      variant="outline"
      className="h-7 gap-1 rounded-full px-2.5 text-xs [&_svg]:size-3"
      disabled={disabled || rawExportPending}
    >
      {rawExportPending ? <Spinner className="size-3" /> : <DownloadIcon className="size-3" />}
      Export
    </Button>
  );

  return (
    <DropdownMenu>
      {iconOnly ? (
        <IconTooltipButton
          tooltip={tooltip}
          disabled={disabled || rawExportPending}
          wrapButton={(button) => <DropdownMenuTrigger asChild>{button}</DropdownMenuTrigger>}
        >
          {rawExportPending ? <Spinner className="size-3" /> : <DownloadIcon className="size-3" />}
        </IconTooltipButton>
      ) : (
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      )}
      <DropdownMenuContent align="end">
        {FORMATS.map(({ format, label, Icon }) => (
          <DropdownMenuItem key={format} onClick={() => onExport(format)}>
            <Icon className="size-3.5" />
            {label}
          </DropdownMenuItem>
        ))}
        {onExportRawEvents && (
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
    </DropdownMenu>
  );
};
