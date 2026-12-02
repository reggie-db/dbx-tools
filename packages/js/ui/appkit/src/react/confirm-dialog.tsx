/** Shared confirmation dialog composition. */

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@databricks/appkit-ui/react";
import type { ComponentProps, ReactNode } from "react";

/** Props for the shared confirmation dialog. */
export interface ConfirmDialogProps {
  /** Whether the dialog is open. */
  open: boolean;
  /** Receive open-state changes from dismissal and actions. */
  onOpenChange: (open: boolean) => void;
  /** Dialog heading. */
  title: ReactNode;
  /** Dialog explanation. */
  description: ReactNode;
  /** Optional content between the explanation and action row. */
  children?: ReactNode;
  /** Optional actions rendered between the cancel and confirm controls. */
  additionalActions?: ReactNode;
  /** Cancel control text. */
  cancelLabel?: ReactNode;
  /** Confirm control text. */
  confirmLabel: ReactNode;
  /** Props passed to the cancel control. */
  cancelProps?: Omit<ComponentProps<typeof AlertDialogCancel>, "children">;
  /** Props passed to the confirm control. */
  confirmProps?: Omit<ComponentProps<typeof AlertDialogAction>, "children">;
  /** Class applied to the dialog content. */
  className?: string;
  /** Class applied to the dialog header. */
  headerClassName?: string;
  /** Class applied to the action row. */
  footerClassName?: string;
}

/** Accessible confirmation dialog with consistent action placement. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  additionalActions,
  cancelLabel = "Cancel",
  confirmLabel,
  cancelProps,
  confirmProps,
  className,
  headerClassName,
  footerClassName,
}: ConfirmDialogProps) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className={className}>
        <AlertDialogHeader className={headerClassName}>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter className={footerClassName}>
          <AlertDialogCancel {...cancelProps}>{cancelLabel}</AlertDialogCancel>
          {additionalActions}
          <AlertDialogAction {...confirmProps}>
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
