/** Shared compact icon action with an accessible tooltip. */

import {
  Button,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cn,
} from "@databricks/appkit-ui/react";
import type { ComponentProps, ReactElement, ReactNode } from "react";

/** Props for the shared compact tooltip action. */
export interface IconTooltipButtonProps extends Omit<ComponentProps<typeof Button>, "children"> {
  /** Visible tooltip text. Also supplies the accessible label when it is a string. */
  tooltip: ReactNode;
  /** Icon or as-child element rendered by the button. */
  children: ReactNode;
  /** Class applied to the tooltip content. */
  tooltipClassName?: string;
  /** Wrap the button in another as-child trigger, such as a popover or dialog trigger. */
  wrapButton?: (button: ReactElement) => ReactElement;
}

/** Compact icon button with one tooltip and accessible-label policy. */
export function IconTooltipButton({
  tooltip,
  children,
  className,
  tooltipClassName,
  wrapButton,
  "aria-label": ariaLabel,
  ...button
}: IconTooltipButtonProps) {
  const iconButton = (
    <Button
      type="button"
      size="icon"
      variant="ghost"
      aria-label={ariaLabel ?? (typeof tooltip === "string" ? tooltip : undefined)}
      className={cn("size-7", className)}
      {...button}
    >
      {children}
    </Button>
  );
  return (
    <Tooltip>
      <TooltipTrigger asChild>{wrapButton ? wrapButton(iconButton) : iconButton}</TooltipTrigger>
      <TooltipContent className={tooltipClassName}>{tooltip}</TooltipContent>
    </Tooltip>
  );
}
