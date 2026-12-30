import { createContext, useMemo, useRef, type ComponentProps, type ReactNode } from "react";
import type { LinkSafetyConfig } from "streamdown";
import { ExternalLinkDialog, isSameOriginLink } from "./_external-link-dialog.tsx";
import type { ChatViewProps } from "./types.ts";

/**
 * Streamdown's link policy with the chat's own dialog, asking the host app first.
 * Streamdown opens a tab when the check is true and the dialog when it is false. A link the
 * host handled needs neither, so its check never settles.
 */
export function chatLinkSafety(onLinkClick?: ChatViewProps["onLinkClick"]) {
  return {
    enabled: true,
    onLinkCheck: (href: string) => {
      const url = URL.canParse(href, document.baseURI)
        ? new URL(href, document.baseURI)
        : undefined;
      if (url && onLinkClick?.(url) === true) return new Promise<boolean>(() => {});
      return isSameOriginLink(href);
    },
    renderModal: (props: ComponentProps<typeof ExternalLinkDialog>) => (
      <ExternalLinkDialog {...props} />
    ),
  } satisfies LinkSafetyConfig;
}

/** Link policy every Markdown and record renderer in the chat reads. */
export const ChatLinkSafetyContext = createContext<LinkSafetyConfig>(chatLinkSafety());

/** Give the transcript below it the host app's link handler. */
export function ChatLinkSafetyProvider({
  onLinkClick,
  children,
}: Pick<ChatViewProps, "onLinkClick"> & { children: ReactNode }) {
  // Settled messages do not render again, so they hold one policy that reads the latest handler.
  const handler = useRef(onLinkClick);
  handler.current = onLinkClick;
  const value = useMemo(() => chatLinkSafety((url) => handler.current?.(url)), []);
  return <ChatLinkSafetyContext.Provider value={value}>{children}</ChatLinkSafetyContext.Provider>;
}
