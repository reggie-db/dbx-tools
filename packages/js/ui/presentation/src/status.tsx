/** Compact actionable editor conflict and error states. */
import type { ReactNode } from "react";

export interface PresentationEditorStatusProps {
  readonly conflictRevision?: number;
  readonly error?: Error;
  readonly pendingCount?: number;
  readonly onReviewLatest?: () => void;
  readonly onRetry?: () => void;
  readonly onDiscardLocal?: () => void;
}

function ActionButton({
  children,
  onClick,
}: {
  readonly children: ReactNode;
  readonly onClick?: () => void;
}) {
  if (!onClick) return null;
  return (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  );
}

/** Show only state and recovery actions; normal editing renders no notice. */
export function PresentationEditorStatus({
  conflictRevision,
  error,
  pendingCount = 0,
  onReviewLatest,
  onRetry,
  onDiscardLocal,
}: PresentationEditorStatusProps) {
  if (conflictRevision !== undefined) {
    return (
      <section role="alert" aria-label="Presentation save conflict">
        <strong>Newer revision available</strong>
        <span>
          {pendingCount === 1
            ? "Your unsaved change is still here."
            : `${pendingCount} unsaved changes are still here.`}
        </span>
        <div>
          <ActionButton onClick={onReviewLatest}>Review latest</ActionButton>
          <ActionButton onClick={onDiscardLocal}>Discard local changes</ActionButton>
        </div>
      </section>
    );
  }
  if (error) {
    return (
      <section role="alert" aria-label="Presentation save error">
        <strong>Could not save changes</strong>
        <span>{error.message}</span>
        <ActionButton onClick={onRetry}>Retry save</ActionButton>
      </section>
    );
  }
  return null;
}
