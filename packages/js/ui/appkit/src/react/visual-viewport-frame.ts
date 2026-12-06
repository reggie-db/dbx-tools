import { useLayoutEffect, type RefObject } from "react";
import { observeVisualViewportFrame } from "./_visual-viewport-frame.ts";

/** Configure which focused controls open an on-screen keyboard. */
export interface VisualViewportFrameOptions {
  /** CSS selector for controls that need the visible viewport when focused. */
  inputSelector?: string;
}

/** Align a `dbx-viewport-frame` element with the visible browser viewport. */
export function useVisualViewportFrame(
  frameRef: RefObject<HTMLElement | null>,
  options: VisualViewportFrameOptions = {},
): void {
  const inputSelector =
    options.inputSelector ??
    'textarea, input:not([type]), input[type="text"], [contenteditable="true"]';
  useLayoutEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    return observeVisualViewportFrame(frame, inputSelector);
  }, [frameRef, inputSelector]);
}
