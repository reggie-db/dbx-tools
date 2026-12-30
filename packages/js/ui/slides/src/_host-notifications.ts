import {
  SlidesNotificationEventSchema,
  type SlidesNotification,
  type SlidesNotificationModeMessage,
  type SlidesNotificationResponse,
} from "@dbx-tools/slides/embed";
import { useEffect, useId, type RefObject } from "react";
import { toast } from "sonner";

/** Adapt only the active frame's native notices to AppKit's Sonner notification owner. */
export function useHostNotifications(
  frameRef: RefObject<HTMLIFrameElement | null>,
  frameKey: string,
  serviceUrl: string,
  ready: boolean,
  mode: SlidesNotificationModeMessage["mode"],
): string {
  const toasterId = useId();
  useEffect(() => {
    const frame = frameRef.current?.contentWindow;
    if (!ready || !frame || mode !== "host") return;
    const origin = new URL(serviceUrl, window.location.href).origin;
    const open = new Map<string, SlidesNotification>();
    const toastId = (id: string) => `${toasterId}:${id}`;
    const receive = (event: MessageEvent) => {
      if (event.source !== frame || event.origin !== origin) return;
      const parsed = SlidesNotificationEventSchema.safeParse(event.data);
      if (!parsed.success) return;
      const message = parsed.data;
      if (message.type === "dbx-slides:notification-dismiss") {
        if (open.delete(message.id)) toast.dismiss(toastId(message.id));
        return;
      }
      const { id, status, text, actionLabel, persistent } = message;
      open.set(id, message);
      const respond = (response: SlidesNotificationResponse["response"]) => {
        // An old action must not act on an updated notice or a replacement frame.
        if (open.get(id) !== message) return;
        open.delete(id);
        frame.postMessage(
          {
            type: "dbx-slides:notification-response",
            id,
            response,
          } satisfies SlidesNotificationResponse,
          origin,
        );
      };
      const show = status === "working" ? toast.loading : toast[status];
      show(text, {
        id: toastId(id),
        toasterId,
        duration: persistent ? Infinity : 5000,
        action: actionLabel ? { label: actionLabel, onClick: () => respond("action") } : undefined,
        onDismiss: () => respond("dismiss"),
        onAutoClose: () => {
          if (open.get(id) === message) open.delete(id);
        },
      });
    };
    window.addEventListener("message", receive);
    frame.postMessage(
      { type: "dbx-slides:notifications", mode } satisfies SlidesNotificationModeMessage,
      origin,
    );
    return () => {
      window.removeEventListener("message", receive);
      frame.postMessage(
        {
          type: "dbx-slides:notifications",
          mode: "native",
        } satisfies SlidesNotificationModeMessage,
        origin,
      );
      const ids = [...open.keys()];
      open.clear();
      for (const id of ids) toast.dismiss(toastId(id));
    };
  }, [frameRef, frameKey, serviceUrl, ready, mode, toasterId]);
  return toasterId;
}
