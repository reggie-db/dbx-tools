import {
  parseSlidesBridgeMessage,
  slidesBridgeCancel,
  slidesBridgeRequest,
  type SlidesBridgeScope,
  type SlidesBridgeState,
  type SlidesBridgeStatus,
} from "@dbx-tools/shared-slides";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";

/** How long to wait for the editor to flush before treating the deck as unsafe to leave. */
export const BRIDGE_FLUSH_TIMEOUT_MS = 10_000;

/** Outcome of asking the embedded editor to settle before navigation. */
export type SlidesFlushResult =
  /** Saved, or there is nothing to save. */
  | "ok"
  /** The editor reported unsaved or failed changes, or did not answer in time. */
  | "blocked"
  /** No bridge is connected, so the host cannot confirm it is safe to leave. */
  | "unavailable";

/** Save indicator derived from the editor's bridge state. */
export type SlidesSaveState = "saved" | "saving" | "error";

/** Collapse a bridge state to the three values worth showing. Undefined hides the indicator. */
export function slidesSaveState(state: SlidesBridgeState | undefined): SlidesSaveState | undefined {
  if (!state?.ready) return undefined;
  if (state.error) return "error";
  return state.dirty || state.saving ? "saving" : "saved";
}

/**
 * Track the embedded editor's save state and ask it to flush before the host navigates.
 *
 * Only a same-origin frame speaks the bridge. A cross-origin or viewer frame never
 * announces itself, so `prepareNavigation` reports `unavailable` and the host proceeds.
 * Pass a new `resetKey` whenever the iframe is replaced.
 */
export function useSlidesBridge(frameRef: RefObject<HTMLIFrameElement | null>, resetKey: string) {
  const [state, setState] = useState<SlidesBridgeState>();
  const scope = useRef<SlidesBridgeScope | undefined>(undefined);
  const pending = useRef(new Map<string, (status: SlidesBridgeStatus) => void>());

  useEffect(() => {
    scope.current = undefined;
    setState(undefined);
    for (const settle of pending.current.values()) settle("cancelled");
    pending.current.clear();
  }, [resetKey]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frameRef.current?.contentWindow) return;
      if (event.origin !== window.location.origin) return;
      const message = parseSlidesBridgeMessage(event.data);
      if (!message) return;
      if (message.type === "response") {
        if (message.scope.instanceId !== scope.current?.instanceId) return;
        setState(message.state);
        pending.current.get(message.id)?.(message.status);
        return;
      }
      if (message.type === "ready") scope.current = message.scope;
      if (message.scope.instanceId === scope.current?.instanceId) setState(message.state);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [frameRef]);

  const prepareNavigation = useCallback(async (): Promise<SlidesFlushResult> => {
    const target = frameRef.current?.contentWindow;
    const current = scope.current;
    if (!target || !current) return "unavailable";
    const id = crypto.randomUUID();
    const status = await new Promise<SlidesBridgeStatus | "timeout">((resolve) => {
      const timer = setTimeout(() => {
        pending.current.delete(id);
        resolve("timeout");
      }, BRIDGE_FLUSH_TIMEOUT_MS);
      pending.current.set(id, (outcome) => {
        clearTimeout(timer);
        pending.current.delete(id);
        resolve(outcome);
      });
      target.postMessage(
        slidesBridgeRequest(id, current, "prepare-navigation"),
        window.location.origin,
      );
    });
    if (status === "timeout") {
      target.postMessage(slidesBridgeCancel(id, current), window.location.origin);
    }
    return status === "ok" ? "ok" : "blocked";
  }, [frameRef]);

  return { state, saveState: slidesSaveState(state), prepareNavigation };
}
