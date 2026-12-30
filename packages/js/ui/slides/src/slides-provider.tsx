import { Toaster, usePluginClientConfig } from "@databricks/appkit-ui/react";
import {
  SLIDES_PLUGIN_NAME,
  SlidesClientConfigSchema,
  SlidesFullscreenMessageSchema,
  slidesFrameUrl,
  type SlidesClientConfig,
  type SlidesDeck,
  type SlidesFrameMode,
  type SlidesHostMessage,
} from "@dbx-tools/shared-slides";
import type { SlidesThemeTokens, SlidesNotificationModeMessage } from "@dbx-tools/slides/embed";
import {
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { SlidesActionFailure, callSlidesAction } from "./_action-client.ts";
import { type SlidesSaveState, useSlidesBridge } from "./_bridge.ts";
import { useHostNotifications } from "./_host-notifications.ts";
import { useHostAppearance } from "./_host-theme.ts";
import { MOBILE_VIEWER_QUERY } from "./_mobile-query.ts";

/** Mobile always uses the native viewer; wider screens use the native editor. */
export function slidesFrameMode(mobile: boolean): SlidesFrameMode {
  return mobile ? "viewer" : "editor";
}

/** Short message with an optional way to reverse the action it reports. */
export interface SlidesNotice {
  /** What happened. */
  text: string;
  /** Reverse the action. Absent when it cannot be undone. */
  undo?: () => void;
}

/** Everything {@link SlidesDeckPicker} and {@link SlidesFrame} share. */
export interface SlidesContextValue {
  /** Published AppKit plugin configuration. */
  config: SlidesClientConfig;
  /** True when the page, not the embedded editor, lists, names, creates, and deletes decks. */
  hostFileActions: boolean;
  /** True below the mobile breakpoint, where only the viewer is embedded. */
  mobile: boolean;
  /** Decks the current identity can open, in server order. */
  decks: readonly SlidesDeck[];
  /** Decks in the trash. Empty unless the host owns file actions. */
  trashed: readonly SlidesDeck[];
  /** The deck shown in the frame. */
  selected: SlidesDeck | undefined;
  /** True when the requested deck is not among the listed decks. */
  missing: boolean;
  /** True while the first list loads. */
  loading: boolean;
  /** List failure. */
  error: string | undefined;
  /** Deck with a request in flight. */
  busyId: string | undefined;
  /** Failure of the last deck action. */
  actionError: string | undefined;
  /** Clear the last action failure. */
  dismissActionError: () => void;
  /** Result of the last action, with undo when one exists. */
  notice: SlidesNotice | undefined;
  /** Clear the notice. */
  dismissNotice: () => void;
  /** Deck the user tried to open while the editor still held unsaved changes. */
  blockedDeckId: string | undefined;
  /** Ask the editor to save again and then open the blocked deck. */
  retryBlocked: () => Promise<void>;
  /** Stay on the current deck. */
  dismissBlocked: () => void;
  /** Save state of the open deck, or undefined when the editor does not report it. */
  saveState: SlidesSaveState | undefined;
  /** Open a deck after the editor has saved. Resolves true when the deck changed. */
  select: (id: string) => Promise<boolean>;
  /** Create a deck and open it. */
  create: (name: string) => Promise<void>;
  /** Rename a deck. */
  rename: (deck: SlidesDeck, name: string) => Promise<void>;
  /** Copy a deck. */
  copy: (deck: SlidesDeck) => Promise<void>;
  /** Move a deck to the trash. */
  trash: (deck: SlidesDeck) => Promise<void>;
  /** Move a deck out of the trash. */
  restore: (deck: SlidesDeck) => Promise<void>;
  /** Delete a trashed deck permanently. */
  remove: (deck: SlidesDeck) => Promise<void>;
  /** Reload the deck list without touching the frame. A failure keeps the current list. */
  refresh: () => Promise<void>;
  /** Reload the deck list and the frame. */
  reload: () => void;
  /** Frame state. */
  frame: {
    ref: RefObject<HTMLIFrameElement | null>;
    url: string | undefined;
    key: string;
    ready: boolean;
    failure: string | undefined;
    onLoad: () => void;
    onError: () => void;
    clearFailure: () => void;
  };
  /** True while the host fills the viewport. */
  expanded: boolean;
  /** Fill or release the viewport. */
  setExpanded: (expanded: boolean) => void;
  /** True when the host can follow a request to open the first deck. */
  canOpenDefault: boolean;
  /** Open the first deck. Used by the missing-deck recovery. */
  openDefault: () => void;
}

const SlidesContext = createContext<SlidesContextValue | undefined>(undefined);

/** Read the nearest {@link SlidesProvider}. */
export function useSlides(): SlidesContextValue {
  const value = useContext(SlidesContext);
  if (!value) throw new Error("Slides components must render inside <SlidesProvider>.");
  return value;
}

/** Host-controlled selection keeps routing outside the external slides application. */
export interface SlidesProviderProps {
  /** Deck identifier selected by the host route or other application state. */
  readonly deckId?: string;
  /** Notify the host when a different deck is selected. */
  readonly onDeckChange?: (id: string) => void;
  /** Override native chrome tokens, including optional font-face stylesheet URLs. Decks are unchanged. */
  readonly themeTokens?: SlidesThemeTokens;
  /** AppKit renders frame notifications by default; native leaves them inside dbx-slides. */
  readonly notifications?: SlidesNotificationModeMessage["mode"];
  readonly children: ReactNode;
}

const failureMessage = (reason: unknown, fallback: string): string =>
  reason instanceof Error ? reason.message : fallback;

/**
 * Load the current identity's decks, own the iframe and its save bridge, and expose the deck
 * actions to {@link SlidesDeckPicker} and {@link SlidesFrame}. Place both anywhere below it.
 */
export function SlidesProvider({
  deckId,
  onDeckChange,
  themeTokens,
  notifications = "host",
  children,
}: SlidesProviderProps) {
  const config = SlidesClientConfigSchema.parse(usePluginClientConfig<unknown>(SLIDES_PLUGIN_NAME));
  const hostFileActions = config.fileActions === "host";
  const mobile = useMobileViewer();
  const [localId, setLocalId] = useState<string>();
  const [all, setAll] = useState<SlidesDeck[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [listNonce, setListNonce] = useState(0);
  const [frameNonce, setFrameNonce] = useState(0);
  const [loadedFrame, setLoadedFrame] = useState<string>();
  const [frameLoad, setFrameLoad] = useState(0);
  const [frameFailure, setFrameFailure] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const [busyId, setBusyId] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [notice, setNotice] = useState<SlidesNotice>();
  const [blockedDeckId, setBlockedDeckId] = useState<string>();
  const frameRef = useRef<HTMLIFrameElement>(null);

  const decks = useMemo(() => all.filter((deck) => !deck.trashedAt), [all]);
  const trashed = useMemo(() => all.filter((deck) => deck.trashedAt), [all]);
  const requestedId = deckId ?? localId ?? config.defaultDeckId;
  const selected =
    decks.find((deck) => deck.id === requestedId) ??
    (requestedId === undefined ? decks[0] : undefined);
  const missing = !loading && requestedId !== undefined && decks.length > 0 && !selected;

  const mode = slidesFrameMode(mobile);
  const frameUrl = selected ? slidesFrameUrl(config.serviceUrl, selected.id, mode) : undefined;
  // The viewer draws the deck once, so a newer revision in the list needs a new frame.
  const revision = mode === "viewer" ? selected?.revision : undefined;
  const frameKey = `${frameNonce}:${mode}:${revision}:${frameUrl}`;
  const bridge = useSlidesBridge(frameRef, frameKey);

  // Native routing needs a deck that exists and is not trashed to anchor each request.
  const via = useRef<string | undefined>(undefined);
  via.current = selected?.id ?? decks[0]?.id;

  const listRequest = useRef(0);
  const loadDecks = useCallback(
    async (signal?: AbortSignal): Promise<SlidesDeck[]> => {
      const request = ++listRequest.current;
      const next = await callSlidesAction(
        config.basePath,
        "deck.list",
        hostFileActions ? { includeTrashed: true } : {},
        { signal },
      );
      // A slower, older answer must not undo a newer one.
      if (!signal?.aborted && request === listRequest.current) setAll(next);
      return next;
    },
    [config.basePath, hostFileActions],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);
    loadDecks(controller.signal)
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(failureMessage(reason, "Could not load slides."));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [loadDecks, listNonce]);

  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (
        event.source !== frameRef.current?.contentWindow ||
        event.origin !== new URL(config.serviceUrl, window.location.href).origin ||
        !SlidesFullscreenMessageSchema.safeParse(event.data).success
      ) {
        return;
      }
      setExpanded((value) => !value);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [config.serviceUrl]);

  useEffect(() => {
    if (!expanded) return;
    const escape = (event: KeyboardEvent) => {
      // An open popover or menu consumes Escape first.
      if (event.key === "Escape" && !event.defaultPrevented) setExpanded(false);
    };
    window.addEventListener("keydown", escape);
    const frameWindow = frameRef.current?.contentWindow;
    // Managed frames share the application origin. External frames use the close control.
    let removeFrameListener = () => {};
    try {
      frameWindow?.addEventListener("keydown", escape);
      removeFrameListener = () => frameWindow?.removeEventListener("keydown", escape);
    } catch {
      /* Cross-origin frame. */
    }
    return () => {
      window.removeEventListener("keydown", escape);
      removeFrameListener();
    };
  }, [expanded]);

  const open = useCallback(
    (id: string) => {
      setLocalId(id);
      onDeckChange?.(id);
    },
    [onDeckChange],
  );

  const select = useCallback(
    async (id: string): Promise<boolean> => {
      if (id === selected?.id) return true;
      setBusyId(id);
      try {
        if ((await bridge.prepareNavigation()) === "blocked") {
          setBlockedDeckId(id);
          return false;
        }
      } finally {
        setBusyId(undefined);
      }
      setBlockedDeckId(undefined);
      open(id);
      return true;
    },
    [bridge, open, selected?.id],
  );

  const run = useCallback(
    async (id: string | undefined, work: () => Promise<void>) => {
      setBusyId(id);
      setActionError(undefined);
      try {
        await work();
      } catch (reason) {
        if (reason instanceof SlidesActionFailure && reason.stale) {
          const refreshed = await loadDecks().catch(() => undefined);
          setActionError(
            refreshed
              ? "That presentation changed elsewhere. The list is current; try again."
              : "That presentation changed elsewhere. Could not refresh the list. Reload the page.",
          );
        } else {
          setActionError(failureMessage(reason, "Could not complete that action."));
        }
      } finally {
        setBusyId(undefined);
      }
    },
    [loadDecks],
  );

  // A write on the open deck must follow the editor's own saves, or its revision goes stale.
  const settle = useCallback(
    async (deck: SlidesDeck) => {
      if (deck.id !== selected?.id) return;
      if ((await bridge.prepareNavigation()) === "blocked") {
        throw new Error(`Changes to \u201c${deck.title}\u201d have not saved yet. Try again.`);
      }
    },
    [bridge, selected?.id],
  );

  const current = useCallback(
    async (deck: SlidesDeck): Promise<{ fresh: SlidesDeck; anchor: string | undefined }> => {
      const list = await loadDecks();
      const fresh = list.find((candidate) => candidate.id === deck.id);
      if (!fresh) throw new Error(`\u201c${deck.title}\u201d no longer exists.`);
      return { fresh, anchor: list.find((candidate) => !candidate.trashedAt)?.id };
    },
    [loadDecks],
  );

  const restore = (deck: SlidesDeck) =>
    run(deck.id, async () => {
      const { fresh, anchor } = await current(deck);
      await callSlidesAction(
        config.basePath,
        "deck.restore",
        { id: deck.id, baseRevision: fresh.revision },
        { deckId: anchor },
      );
      await loadDecks();
      setNotice({ text: `Restored \u201c${deck.title}\u201d` });
    });

  const ready = !loading && frameUrl !== undefined && loadedFrame === frameKey;
  const appearance = useHostAppearance(themeTokens);
  const toasterId = useHostNotifications(
    frameRef,
    `${frameKey}:${frameLoad}`,
    config.serviceUrl,
    ready,
    notifications,
  );
  const post = useCallback(
    (message: SlidesHostMessage) => {
      const origin = new URL(config.serviceUrl, window.location.href).origin;
      frameRef.current?.contentWindow?.postMessage(message, origin);
    },
    [config.serviceUrl],
  );
  // A frame that loads or is replaced has to be told both again.
  useEffect(() => {
    if (ready && appearance) post(appearance);
  }, [post, ready, frameKey, frameLoad, appearance]);
  useEffect(() => {
    if (ready) post({ type: "dbx-slides:present", on: expanded });
  }, [post, ready, frameKey, frameLoad, expanded]);

  const value: SlidesContextValue = {
    config,
    hostFileActions,
    mobile,
    decks,
    trashed,
    selected,
    missing,
    loading,
    error,
    busyId,
    actionError,
    dismissActionError: () => setActionError(undefined),
    notice,
    dismissNotice: () => setNotice(undefined),
    blockedDeckId,
    retryBlocked: async () => {
      if (blockedDeckId) await select(blockedDeckId);
    },
    dismissBlocked: () => setBlockedDeckId(undefined),
    saveState: bridge.saveState,
    select,
    create: (name) =>
      run(undefined, async () => {
        const created = await callSlidesAction(
          config.basePath,
          "deck.create",
          { name },
          { deckId: via.current },
        );
        await loadDecks();
        await select(created.deckId);
      }),
    rename: (deck, name) =>
      run(deck.id, async () => {
        await settle(deck);
        const { fresh } = await current(deck);
        await callSlidesAction(
          config.basePath,
          "deck.rename",
          { name, baseRevision: fresh.revision },
          { deckId: deck.id },
        );
        await loadDecks();
        if (deck.id === selected?.id) setFrameNonce((nonce) => nonce + 1);
      }),
    copy: (deck) =>
      run(deck.id, async () => {
        await settle(deck);
        const { fresh } = await current(deck);
        await callSlidesAction(
          config.basePath,
          "deck.copy",
          { id: deck.id, name: `Copy of ${deck.title}`, baseRevision: fresh.revision },
          { deckId: deck.id },
        );
        await loadDecks();
      }),
    trash: (deck) =>
      run(deck.id, async () => {
        await settle(deck);
        const { fresh } = await current(deck);
        await callSlidesAction(
          config.basePath,
          "deck.trash",
          { id: deck.id, baseRevision: fresh.revision },
          { deckId: deck.id },
        );
        const remaining = (await loadDecks()).filter((candidate) => !candidate.trashedAt);
        if (deck.id === selected?.id && remaining[0]) open(remaining[0].id);
        setNotice({
          text: `Moved \u201c${deck.title}\u201d to trash`,
          undo: () => void restore(deck),
        });
      }),
    restore,
    remove: (deck) =>
      run(deck.id, async () => {
        const { fresh, anchor } = await current(deck);
        await callSlidesAction(
          config.basePath,
          "deck.remove",
          { id: deck.id, confirm: true, baseRevision: fresh.revision },
          { deckId: anchor },
        );
        await loadDecks();
      }),
    refresh: async () => {
      await loadDecks().catch(() => undefined);
    },
    reload: () => {
      setListNonce((nonce) => nonce + 1);
      setFrameNonce((nonce) => nonce + 1);
      setFrameFailure(undefined);
    },
    frame: {
      ref: frameRef,
      url: frameUrl,
      key: frameKey,
      ready,
      failure: error ?? frameFailure,
      onLoad: () => {
        setLoadedFrame(frameKey);
        setFrameLoad((load) => load + 1);
      },
      onError: () => setFrameFailure("Could not load the slides frame."),
      clearFailure: () => setFrameFailure(undefined),
    },
    expanded,
    setExpanded,
    canOpenDefault: deckId === undefined || onDeckChange !== undefined,
    openDefault: () => {
      if (decks[0]) open(decks[0].id);
    },
  };

  return (
    <SlidesContext.Provider value={value}>
      {children}
      {notifications === "host" ? (
        <Toaster id={toasterId} theme={appearance?.theme} closeButton />
      ) : null}
    </SlidesContext.Provider>
  );
}

function useMobileViewer(): boolean {
  const [mobile, setMobile] = useState(
    () => typeof window === "undefined" || window.matchMedia(MOBILE_VIEWER_QUERY).matches,
  );
  useEffect(() => {
    const media = window.matchMedia(MOBILE_VIEWER_QUERY);
    const update = (): void => setMobile(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return mobile;
}
