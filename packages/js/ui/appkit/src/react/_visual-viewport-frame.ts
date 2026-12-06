const VISUAL_VIEWPORT_EVENTS = ["resize", "scroll", "scrollend"] as const;
const KEYBOARD_INSET_THRESHOLD_PX = 80;
const KEYBOARD_CLOSE_DURATION_MS = 460;
const KEYBOARD_CLOSE_FALLBACK_MS = 650;

export function observeVisualViewportFrame(frame: HTMLElement, inputSelector: string): () => void {
  const viewport = window.visualViewport;
  let keyboardCloseTimer = 0;

  const isKeyboardVisible = () =>
    Boolean(viewport && window.innerHeight - viewport.height > KEYBOARD_INSET_THRESHOLD_PX);

  const clearKeyboardClosingState = () => {
    window.clearTimeout(keyboardCloseTimer);
    keyboardCloseTimer = 0;
    delete frame.dataset.keyboardClosing;
  };

  const commit = () => {
    const top = viewport?.pageTop ?? window.scrollY;
    const left = viewport?.pageLeft ?? window.scrollX;
    const width = viewport?.width ?? window.innerWidth;
    const measuredHeight = viewport?.height ?? window.innerHeight;
    const touchInputFocused =
      navigator.maxTouchPoints > 0 && document.activeElement?.matches(inputSelector) === true;
    const keyboardVisible =
      touchInputFocused || window.innerHeight - measuredHeight > KEYBOARD_INSET_THRESHOLD_PX;
    if (keyboardVisible) {
      frame.dataset.keyboardOpen = "true";
    } else {
      delete frame.dataset.keyboardOpen;
    }
    if (frame.dataset.keyboardClosing === "true" && !keyboardVisible) {
      clearKeyboardClosingState();
    }

    frame.style.setProperty("--appkit-viewport-top", `${top}px`);
    frame.style.setProperty("--appkit-viewport-left", `${left}px`);
    frame.style.setProperty("--appkit-viewport-width", `${width}px`);
    frame.style.setProperty("--appkit-viewport-height", `${measuredHeight}px`);
  };

  const handleFocusOut = (event: FocusEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target?.matches(inputSelector) || !isKeyboardVisible()) {
      commit();
      return;
    }

    frame.dataset.keyboardClosing = "true";
    frame.style.setProperty("--appkit-keyboard-close-duration", `${KEYBOARD_CLOSE_DURATION_MS}ms`);
    void frame.offsetHeight;
    frame.style.setProperty("--appkit-viewport-height", `${window.innerHeight}px`);
    window.clearTimeout(keyboardCloseTimer);
    keyboardCloseTimer = window.setTimeout(clearKeyboardClosingState, KEYBOARD_CLOSE_FALLBACK_MS);
  };

  const handleFocusIn = (event: FocusEvent) => {
    const target = event.target instanceof Element ? event.target : null;
    if (navigator.maxTouchPoints > 0 && target?.matches(inputSelector)) {
      frame.dataset.keyboardOpen = "true";
    }
    commit();
  };

  for (const eventName of VISUAL_VIEWPORT_EVENTS) {
    viewport?.addEventListener(eventName, commit);
  }
  window.addEventListener("resize", commit);
  window.addEventListener("scroll", commit, { passive: true });
  document.addEventListener("focusin", handleFocusIn);
  document.addEventListener("focusout", handleFocusOut);
  commit();

  return () => {
    for (const eventName of VISUAL_VIEWPORT_EVENTS) {
      viewport?.removeEventListener(eventName, commit);
    }
    clearKeyboardClosingState();
    window.removeEventListener("resize", commit);
    window.removeEventListener("scroll", commit);
    document.removeEventListener("focusin", handleFocusIn);
    document.removeEventListener("focusout", handleFocusOut);
  };
}
