import { Button } from "@databricks/appkit-ui/react";
import { ConfirmDialog, useCopyFeedback } from "@dbx-tools/ui/react";
import { CheckIcon, CopyIcon, ExternalLinkIcon } from "lucide-react";
import { useMemo } from "react";
import type { LinkSafetyModalProps } from "streamdown";

/** Display and clipboard values for one confirmed chat link. */
export interface LinkPresentation {
  displayUrl: string;
  absoluteUrl: string;
}

/** Return whether a chat URL resolves within the current app origin. */
export function isSameOriginLink(url: string, baseUrl?: string): boolean {
  const base = baseUrl ?? (typeof window === "undefined" ? undefined : window.location.href);
  if (!base) return false;
  try {
    const resolved = new URL(url, base);
    const current = new URL(base);
    return resolved.origin === current.origin;
  } catch {
    return false;
  }
}

/**
 * Resolve a chat link for display and copying.
 *
 * Same-origin HTTP links are shown as a compact path while clipboard actions
 * keep the absolute URL. External origins and non-HTTP schemes remain fully
 * visible so the confirmation never obscures where the user is going.
 */
export function resolveLinkPresentation(url: string, baseUrl?: string): LinkPresentation {
  const fallback = { displayUrl: url, absoluteUrl: url };
  const base = baseUrl ?? (typeof window === "undefined" ? undefined : window.location.href);

  try {
    const resolved = base ? new URL(url, base) : new URL(url);
    const baseOrigin = base ? new URL(base).origin : undefined;
    const isWebLink = resolved.protocol === "http:" || resolved.protocol === "https:";
    const displayUrl =
      isWebLink && resolved.origin === baseOrigin
        ? `${resolved.pathname}${resolved.search}${resolved.hash}` || "/"
        : resolved.href;
    return { displayUrl, absoluteUrl: resolved.href };
  } catch {
    return fallback;
  }
}

/** AppKit-styled confirmation shown before opening a link from assistant markdown. */
export const ExternalLinkDialog = ({ isOpen, onClose, onConfirm, url }: LinkSafetyModalProps) => {
  const link = useMemo(() => resolveLinkPresentation(url), [url]);
  const { copied, copy } = useCopyFeedback();

  return (
    <ConfirmDialog
      open={isOpen}
      onOpenChange={(open) => !open && onClose()}
      title={
        <span className="flex items-center gap-2.5">
          <ExternalLinkIcon className="size-5 shrink-0" aria-hidden="true" />
          Open external link?
        </span>
      }
      description="You're about to visit a link outside this chat."
      className="max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] max-w-lg gap-5 overflow-y-auto border-border/60 p-5 shadow-2xl dark:border-white/10 sm:w-full sm:p-6"
      headerClassName="text-left"
      cancelProps={{ className: "w-full sm:w-auto" }}
      confirmLabel={
        <>
          <ExternalLinkIcon className="size-4" aria-hidden="true" />
          Open link
        </>
      }
      confirmProps={{ className: "w-full sm:w-auto", onClick: onConfirm }}
      additionalActions={
        <Button
          className="w-full sm:w-auto"
          type="button"
          variant="outline"
          onClick={() => void copy(link.absoluteUrl)}
        >
          {copied ? (
            <CheckIcon className="size-4" aria-hidden="true" />
          ) : (
            <CopyIcon className="size-4" aria-hidden="true" />
          )}
          {copied ? "Copied" : "Copy link"}
        </Button>
      }
    >
      <div
        className="max-h-32 overflow-y-auto break-all rounded-md border border-border/50 bg-muted/70 px-3 py-2.5 font-mono text-sm leading-5"
        title={link.absoluteUrl}
      >
        {link.displayUrl}
      </div>
    </ConfirmDialog>
  );
};
