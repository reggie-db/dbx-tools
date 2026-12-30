/** Shared anchored panel that becomes a bottom sheet on narrow screens. */

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
  cn,
  useIsMobile,
} from "@databricks/appkit-ui/react";
import type { ReactNode } from "react";

/** Props for {@link ResponsivePopover}. */
export interface ResponsivePopoverProps {
  /** Whether the panel is open. */
  open: boolean;
  /** Receive open-state changes from dismissal and the trigger. */
  onOpenChange: (open: boolean) => void;
  /** Control that opens the panel. Rendered as the as-child trigger. */
  trigger: ReactNode;
  /** Panel content. */
  children: ReactNode;
  /** Accessible name of the panel. */
  label: string;
  /** Edge of the trigger the desktop popover aligns to. Defaults to start. */
  align?: "start" | "center" | "end";
  /** Force one presentation instead of following the viewport. */
  presentation?: "popover" | "sheet";
  /** Class merged onto the panel in both presentations. */
  className?: string;
}

/**
 * Popover on wide screens and a bottom sheet on narrow ones, with one trigger, one
 * open state, and one accessible name. The panel content is identical in both.
 */
export function ResponsivePopover({
  open,
  onOpenChange,
  trigger,
  children,
  label,
  align = "start",
  presentation,
  className,
}: ResponsivePopoverProps) {
  const mobile = useIsMobile();
  if (presentation === "sheet" || (presentation === undefined && mobile)) {
    return (
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetTrigger asChild>{trigger}</SheetTrigger>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          // Focus the sheet itself: focusing its first field would open a phone's keyboard.
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            (event.target as HTMLElement).focus();
          }}
          className={cn("max-h-[85dvh] gap-0 rounded-t-xl p-0", className)}
        >
          <SheetTitle className="sr-only">{label}</SheetTitle>
          {children}
        </SheetContent>
      </Sheet>
    );
  }
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align={align}
        aria-label={label}
        className={cn("w-[min(24rem,calc(100vw-1rem))] p-0", className)}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
