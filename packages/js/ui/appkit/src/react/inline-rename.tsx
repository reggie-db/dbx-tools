/** Shared inline text editor for naming or renaming a list row. */

import { Input, cn } from "@databricks/appkit-ui/react";
import { useRef, useState } from "react";

/** Props for {@link InlineRenameInput}. */
export interface InlineRenameInputProps {
  /** Current name. The field starts with it selected. */
  value: string;
  /** Accessible name of the field. */
  label: string;
  /** Placeholder shown while the field is empty. */
  placeholder?: string;
  /**
   * Commit an unchanged name when the user presses Enter, instead of cancelling. Use for
   * creation, where the suggested name is the answer. Leaving the field unchanged still
   * cancels. Defaults to false.
   */
  allowUnchanged?: boolean;
  /** Receive the trimmed, non-empty name when the user presses Enter or leaves the field. */
  onCommit: (name: string) => void;
  /** Leave without a change: Escape, an empty name, or an unchanged name. */
  onCancel: () => void;
  /** Class merged onto the field. */
  className?: string;
}

/**
 * Text field that edits one name in place. Enter commits, Escape cancels, and leaving the
 * field commits a changed name. The outcome is reported exactly once even when blur
 * follows an Enter or Escape.
 */
export function InlineRenameInput({
  value,
  label,
  placeholder,
  allowUnchanged = false,
  onCommit,
  onCancel,
  className,
}: InlineRenameInputProps) {
  const [draft, setDraft] = useState(value);
  const settled = useRef(false);

  const settle = (commit: boolean, fromBlur = false) => {
    if (settled.current) return;
    settled.current = true;
    const name = draft.trim();
    const changed = name !== value.trim();
    if (commit && name && (changed || (allowUnchanged && !fromBlur))) onCommit(name);
    else onCancel();
  };

  return (
    <Input
      autoFocus
      value={draft}
      aria-label={label}
      placeholder={placeholder}
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setDraft(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          settle(true);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          settle(false);
        }
      }}
      onBlur={() => settle(true, true)}
      className={cn("h-8 text-sm", className)}
    />
  );
}
