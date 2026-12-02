/** Shared clipboard feedback and compact copy action. */

import { Button, Tooltip, TooltipContent, TooltipTrigger, cn } from "@databricks/appkit-ui/react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ComponentProps } from "react";

import { copyText } from "./clipboard.ts";

/** Copy text and expose transient success feedback. */
export function useCopyFeedback(durationMs = 1_500) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  const copy = useCallback(
    async (value: string): Promise<boolean> => {
      const success = await copyText(value);
      if (!success) return false;
      setCopied(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), durationMs);
      return true;
    },
    [durationMs],
  );
  const reset = useCallback(() => {
    clearTimeout(timer.current);
    setCopied(false);
  }, []);
  return { copied, copy, reset } as const;
}

/** Props for the shared compact copy action. */
export interface CopyButtonProps extends Omit<
  ComponentProps<typeof Button>,
  "children" | "onClick"
> {
  /** Text written to the clipboard. */
  value: string;
  /** Accessible label and tooltip before a successful copy. */
  label?: string;
  /** Accessible label and tooltip during success feedback. */
  copiedLabel?: string;
  /** Class applied to the copy and success icons. */
  iconClassName?: string;
}

/** Compact icon button with clipboard fallback and transient success feedback. */
export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  iconClassName,
  className,
  ...button
}: CopyButtonProps) {
  const { copied, copy, reset } = useCopyFeedback();
  useEffect(() => reset(), [reset, value]);
  const accessibleLabel = copied ? copiedLabel : label;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          aria-label={accessibleLabel}
          className={cn("size-7", className)}
          onClick={() => void copy(value)}
          {...button}
        >
          {copied ? (
            <CheckIcon className={iconClassName} aria-hidden="true" />
          ) : (
            <CopyIcon className={iconClassName} aria-hidden="true" />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{accessibleLabel}</TooltipContent>
    </Tooltip>
  );
}
