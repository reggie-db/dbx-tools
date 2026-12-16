/** Shared two-step destructive entry for dropdown menus. */

import { DropdownMenuItem } from "@databricks/appkit-ui/react";
import { type ReactNode, useState } from "react";

/** Props for {@link ConfirmMenuItem}. */
export interface ConfirmMenuItemProps {
  /** Label before the first selection. */
  label: ReactNode;
  /** Label after the first selection. Defaults to "Confirm". */
  confirmLabel?: ReactNode;
  /** Leading icon. */
  icon?: ReactNode;
  /** Run after the second selection. */
  onConfirm: () => void;
  /** Disable the entry. */
  disabled?: boolean;
}

/**
 * Destructive menu entry that keeps the menu open on the first selection and acts on the
 * second. The armed state lives with the item, so closing the menu disarms it.
 */
export function ConfirmMenuItem({
  label,
  confirmLabel = "Confirm",
  icon,
  onConfirm,
  disabled,
}: ConfirmMenuItemProps) {
  const [armed, setArmed] = useState(false);
  return (
    <DropdownMenuItem
      variant="destructive"
      disabled={disabled}
      onSelect={(event) => {
        if (!armed) {
          event.preventDefault();
          setArmed(true);
          return;
        }
        setArmed(false);
        onConfirm();
      }}
    >
      {icon}
      {armed ? confirmLabel : label}
    </DropdownMenuItem>
  );
}
