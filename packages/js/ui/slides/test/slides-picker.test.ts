import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test";
import {
  SlidesThemeMessageSchema,
  SlidesNotificationModeMessageSchema,
  SlidesNotificationResponseSchema,
} from "@dbx-tools/slides/embed";
import { Window } from "happy-dom";
import type { ToastT } from "sonner";

type Deck = {
  id: string;
  title: string;
  slides: number;
  sections: number;
  revision: number;
  updatedAt: string;
  createdAt: string;
  trashedAt?: string;
};

let fileActions: "host" | "native" = "host";
let covers = false;
let coverRequests: string[] = [];
let coverResponse: () => Promise<Response>;
let reveal: Map<Element, (visible: boolean) => void>;

const names = [
  "window",
  "document",
  "navigator",
  "Element",
  "HTMLElement",
  "HTMLInputElement",
  "Node",
  "Event",
  "KeyboardEvent",
  "MouseEvent",
  "PointerEvent",
  "MessageEvent",
  "DocumentFragment",
  "NodeFilter",
  "HTMLIFrameElement",
  "SVGElement",
  "CustomEvent",
  "MutationObserver",
  "ResizeObserver",
  "IntersectionObserver",
  "getComputedStyle",
  "requestAnimationFrame",
  "cancelAnimationFrame",
  "IS_REACT_ACT_ENVIRONMENT",
];
const originals = names.map((name) => ({
  name,
  descriptor: Object.getOwnPropertyDescriptor(globalThis, name),
}));
const originalFetch = globalThis.fetch;

let browser: Window;
let decks: Deck[];
let calls: Array<{ action: string; deck: string | null; body: Record<string, unknown> }>;
let failNext: { status: number; message: string; failRefresh?: boolean } | undefined;
let root: import("react-dom/client").Root;
let container: HTMLElement;
let react: typeof import("react");
let SlidesHost: typeof import("../index.ts").SlidesHost;

const deck = (id: string, title: string, revision = 1, extra: Partial<Deck> = {}): Deck => ({
  id,
  title,
  slides: 5,
  sections: 1,
  revision,
  updatedAt: "2026-12-15T10:00:00.000Z",
  createdAt: "2026-12-01T10:00:00.000Z",
  ...extra,
});

function installFetch() {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input), "https://example.test");
    if (url.pathname === "/api/slides/covers") {
      coverRequests.push(url.searchParams.get("deck")!);
      return coverResponse();
    }
    const action = url.pathname.split("/").pop()!;
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    calls.push({ action, deck: url.searchParams.get("deck"), body });
    if (failNext && (action !== "deck.list" || failNext.status === 503)) {
      const { status, message } = failNext;
      failNext = failNext.failRefresh ? { status: 503, message: "Unavailable" } : undefined;
      return Response.json({ error: { message, status } }, { status });
    }
    const find = () => decks.find((candidate) => candidate.id === (body.id as string))!;
    switch (action) {
      case "deck.list":
        return Response.json(
          decks.filter((candidate) => body.includeTrashed === true || !candidate.trashedAt),
        );
      case "deck.rename": {
        const target = decks.find((candidate) => candidate.id === url.searchParams.get("deck"))!;
        target.title = body.name as string;
        target.revision += 1;
        return Response.json({ title: target.title, revision: target.revision });
      }
      case "deck.trash": {
        const target = find();
        target.trashedAt = "2026-12-16T10:00:00.000Z";
        return Response.json({ id: target.id, trashedAt: target.trashedAt, revision: 2 });
      }
      case "deck.restore": {
        const target = find();
        delete target.trashedAt;
        return Response.json({ id: target.id, trashedAt: null, revision: 3 });
      }
      case "deck.remove":
        decks = decks.filter((candidate) => candidate.id !== body.id);
        return Response.json({ id: body.id, removed: true });
      case "deck.create": {
        decks.unshift(deck("fresh", body.name as string, 0));
        return Response.json({ deckId: "fresh", title: body.name, revision: 0 });
      }
      case "deck.copy": {
        decks.push(deck("copy", body.name as string, 0));
        return Response.json({ deckId: "copy", title: body.name, revision: 0 });
      }
    }
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;
}

beforeEach(async () => {
  fileActions = "host";
  covers = false;
  coverRequests = [];
  coverResponse = async () => new Response("jpeg", { headers: { "content-type": "image/jpeg" } });
  reveal = new Map();
  failNext = undefined;
  calls = [];
  decks = [deck("q4", "Q4 Business Review", 4), deck("pitch", "Lakebase pitch", 2)];
  browser = new Window({ url: "https://example.test", width: 1280 });
  for (const name of names) {
    Object.defineProperty(globalThis, name, {
      configurable: true,
      writable: true,
      value: name === "IS_REACT_ACT_ENVIRONMENT" ? true : Reflect.get(browser, name),
    });
  }
  Object.defineProperty(browser, "matchMedia", {
    configurable: true,
    value: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
  });
  // Rows report their visibility only when a test reveals them.
  globalThis.IntersectionObserver = class {
    private readonly targets: Element[] = [];
    constructor(private readonly notify: IntersectionObserverCallback) {}
    observe(target: Element) {
      this.targets.push(target);
      reveal.set(target, (isIntersecting) =>
        this.notify(
          [{ isIntersecting } as IntersectionObserverEntry],
          this as unknown as IntersectionObserver,
        ),
      );
    }
    disconnect() {
      for (const target of this.targets) reveal.delete(target);
    }
  } as unknown as typeof IntersectionObserver;
  installFetch();
  // Radix picks its layout-effect and portal behavior at first import, so AppKit UI loads
  // only after the DOM globals exist.
  const appkitUi = await import("@databricks/appkit-ui/react");
  mock.module("@databricks/appkit-ui/react", () => ({
    ...appkitUi,
    // These tests read Sonner's store. Rendering its toasts would start real timers.
    Toaster: () => null,
    usePluginClientConfig: () => ({
      basePath: "/api/slides",
      serviceUrl: "/api/slides/host/",
      fileActions,
      covers,
    }),
  }));
  react = await import("react");
  const { createRoot } = await import("react-dom/client");
  ({ SlidesHost } = await import("../index.ts"));
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  const { act } = react;
  await act(async () => root.unmount());
  await browser.happyDOM.close();
  globalThis.fetch = originalFetch;
  for (const { name, descriptor } of originals) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor);
    else Reflect.deleteProperty(globalThis, name);
  }
});

// Every fake response settles through promise chains only, so draining microtasks is enough.
const flush = () =>
  react.act(async () => {
    for (let turn = 0; turn < 50; turn += 1) await Promise.resolve();
  });
const mount = async (props: Record<string, unknown> = {}) => {
  await react.act(async () => root.render(react.createElement(SlidesHost, props)));
  await flush();
};
const pointer = (target: Element) =>
  react.act(async () => {
    target.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, button: 0, pointerType: "mouse" }),
    );
  });
const click = async (target: Element | undefined | null) => {
  expect(target).toBeTruthy();
  await react.act(async () => {
    target!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
  await flush();
};
const byText = (selector: string, text: string, scope: ParentNode = document) =>
  [...scope.querySelectorAll<HTMLElement>(selector)].find(
    (node) => node.textContent?.trim() === text,
  );
const trigger = () =>
  container.querySelector<HTMLElement>('header button[aria-haspopup="dialog"]')!;
const openPicker = async () => {
  await click(trigger());
};
const rowButton = (title: string) =>
  [...document.querySelectorAll<HTMLElement>("[data-slot=item-list-select]")].find((row) =>
    row.textContent?.includes(title),
  );
const openRowMenu = async (title: string) => {
  const menu = document.querySelector<HTMLElement>(`[aria-label="Actions for ${title}"]`)!;
  await pointer(menu);
};
const type = (input: HTMLInputElement, value: string) =>
  react.act(async () => {
    const setter = Object.getOwnPropertyDescriptor(
      browser.HTMLInputElement.prototype,
      "value",
    )!.set!;
    input.focus();
    setter.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keyup", { key: "a", bubbles: true }));
  });
const press = (target: Element, key: string) =>
  react.act(async () => {
    target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });

const coverIn = (title: string) =>
  rowButton(title)!.querySelector<HTMLElement>("[data-slot=slides-deck-cover]")!;
const show = async (title: string, visible = true) => {
  await react.act(async () => reveal.get(coverIn(title))!(visible));
  await flush();
};

const loadFrame = async () => {
  const frame = container.querySelector("iframe")!;
  const messages: unknown[] = [];
  // The test DOM does not load iframe documents.
  const source = frame.contentWindow ?? ({} as WindowProxy);
  Object.defineProperty(source, "postMessage", {
    configurable: true,
    value: (message: unknown) => messages.push(message),
  });
  Object.defineProperty(frame, "contentWindow", { configurable: true, value: source });
  await react.act(async () => frame.dispatchEvent(new Event("load")));
  await flush();
  return {
    messages,
    send: async (data: unknown, origin = window.location.origin, sender = source) => {
      await react.act(async () =>
        window.dispatchEvent(new MessageEvent("message", { data, origin, source: sender })),
      );
      await flush();
    },
  };
};

describe("native embedding appearance and notifications", () => {
  it("sends brand font names, resolved host tokens and optional font stylesheets again after changes", async () => {
    const { BrandProvider } = await import("@dbx-tools/ui/branding/react");
    document.documentElement.style.setProperty("--primary", "#ee3322");
    document.documentElement.style.setProperty("--background", "#ffffff");
    document.documentElement.style.setProperty("--border", "var(--unresolved)");
    await react.act(async () =>
      root.render(
        react.createElement(BrandProvider, {
          context: {
            typography: {
              sans: '"Brand Sans", sans-serif',
              display: '"Brand Display", serif',
              mono: '"Brand Mono", monospace',
            },
          },
          children: react.createElement(SlidesHost, {
            themeTokens: { fontStylesheets: ["/fonts/brand.css"], radius: "8px" },
          }),
        }),
      ),
    );
    await flush();
    const { messages } = await loadFrame();
    const appearances = () =>
      messages.flatMap((message) => {
        const parsed = SlidesThemeMessageSchema.safeParse(message);
        return parsed.success ? [parsed.data] : [];
      });
    expect(appearances().at(-1)).toEqual({
      type: "dbx-slides:theme",
      theme: "light",
      tokens: {
        fontFamily: '"Brand Sans", sans-serif',
        headingFontFamily: '"Brand Display", serif',
        monoFontFamily: '"Brand Mono", monospace',
        primary: "#ee3322",
        background: "#ffffff",
        fontStylesheets: ["/fonts/brand.css"],
        radius: "8px",
      },
    });
    await react.act(async () => {
      document.documentElement.classList.add("dark");
      document.documentElement.style.setProperty("--background", "#101010");
    });
    await flush();
    expect(appearances().at(-1)?.theme).toBe("dark");
    expect(appearances().at(-1)?.tokens?.background).toBe("#101010");
    const reloaded = await loadFrame();
    expect(
      reloaded.messages.some(
        (message) => SlidesThemeMessageSchema.safeParse(message).data?.theme === "dark",
      ),
    ).toBe(true);
    expect(
      reloaded.messages.some(
        (message) => SlidesNotificationModeMessageSchema.safeParse(message).data?.mode === "host",
      ),
    ).toBe(true);
  });

  it("updates AppKit toasts by id, rejects untrusted messages and returns actions and dismissals", async () => {
    await mount();
    const { toast } = await import("sonner");
    const { messages, send } = await loadFrame();
    expect(
      messages.some(
        (message) => SlidesNotificationModeMessageSchema.safeParse(message).data?.mode === "host",
      ),
    ).toBe(true);
    const notice = {
      type: "dbx-slides:notification",
      id: "export-1",
      status: "working",
      text: "Export in progress",
      persistent: true,
    };
    const current = (id = notice.id) =>
      toast
        .getToasts()
        .filter((entry): entry is ToastT => !("dismiss" in entry))
        .find((entry) => String(entry.id).endsWith(`:${id}`));
    await send(notice, "https://untrusted.test");
    await send(notice, window.location.origin, window);
    await send({ ...notice, status: "invalid" });
    expect(current()).toBeUndefined();
    await send(notice);
    const working = current()!;
    expect(working.type).toBe("loading");
    expect(working.duration).toBe(Infinity);
    await send({
      ...notice,
      status: "success",
      text: "Export finished",
      persistent: false,
      actionLabel: "Open",
    });
    const completed = toast
      .getToasts()
      .filter((entry): entry is ToastT => !("dismiss" in entry))
      .find((entry) => entry.id === working.id)!;
    expect(completed.title).toBe("Export finished");
    expect(completed.type).toBe("success");
    expect(completed.duration).toBe(5000);
    const action = completed.action;
    if (!action || typeof action !== "object" || !("onClick" in action)) {
      throw new Error("Missing native action");
    }
    await react.act(async () => Reflect.apply(action.onClick, undefined, []));
    const responses = () =>
      messages.flatMap((message) => {
        const parsed = SlidesNotificationResponseSchema.safeParse(message);
        return parsed.success ? [parsed.data] : [];
      });
    expect(responses()).toEqual([
      { type: "dbx-slides:notification-response", id: notice.id, response: "action" },
    ]);
    // An action followed by Sonner dismissal must not invoke the native callback twice.
    completed.onDismiss?.(completed);
    expect(responses()).toHaveLength(1);
    await send({ ...notice, id: "dismiss", status: "error" });
    const dismissed = current("dismiss")!;
    dismissed.onDismiss?.(dismissed);
    expect(responses().at(-1)?.response).toBe("dismiss");
    await send({ ...notice, id: "settled" });
    const settled = current("settled")!;
    await send({ type: "dbx-slides:notification-dismiss", id: "settled" });
    expect(
      toast
        .getToasts()
        .filter((entry): entry is ToastT => !("dismiss" in entry))
        .find((entry) => entry.id === settled.id),
    ).toBeUndefined();
  });

  it("leaves notifications native when requested and clears old frame notices on replacement", async () => {
    await mount({ notifications: "native" });
    const { toast } = await import("sonner");
    let frame = await loadFrame();
    expect(
      frame.messages.some(
        (message) => SlidesNotificationModeMessageSchema.safeParse(message).success,
      ),
    ).toBe(false);
    await mount({ notifications: "host" });
    frame = await loadFrame();
    await frame.send({
      type: "dbx-slides:notification",
      id: "old-frame",
      status: "error",
      text: "Old frame failure",
      persistent: true,
      actionLabel: "Retry",
    });
    const old = toast
      .getToasts()
      .filter((entry): entry is ToastT => !("dismiss" in entry))
      .find((entry) => entry.title === "Old frame failure")!;
    expect(old).toBeTruthy();
    await mount({ deckId: "pitch" });
    expect(
      toast
        .getToasts()
        .filter((entry): entry is ToastT => !("dismiss" in entry))
        .some((entry) => entry.id === old.id),
    ).toBe(false);
    const before = frame.messages.length;
    if (old.action && typeof old.action === "object" && "onClick" in old.action) {
      Reflect.apply(old.action.onClick, undefined, []);
    }
    expect(frame.messages).toHaveLength(before);
  });
});

describe("deck covers", () => {
  it("loads a cover when its row is shown and reuses it until the deck changes", async () => {
    covers = true;
    await mount();
    await openPicker();
    expect(coverRequests).toEqual([]);
    expect(coverIn("Lakebase pitch").querySelector("svg")).toBeTruthy();
    await show("Lakebase pitch");
    expect(coverRequests).toEqual(["pitch"]);
    expect(coverIn("Lakebase pitch").querySelector("img")?.getAttribute("src")).toStartWith(
      "blob:",
    );
    expect(coverIn("Q4 Business Review").querySelector("img")).toBeNull();

    await click(trigger());
    await openPicker();
    await show("Lakebase pitch");
    expect(coverRequests).toEqual(["pitch"]);
    expect(coverIn("Lakebase pitch").querySelector("img")).toBeTruthy();

    await openRowMenu("Lakebase pitch");
    await click(byText('[role="menuitem"]', "Rename"));
    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="Name of Lakebase pitch"]',
    )!;
    await type(input, "New pitch");
    await press(input, "Enter");
    await flush();
    await show("New pitch");
    expect(coverRequests).toEqual(["pitch", "pitch"]);
  });

  it("shows the new cover after the open deck was edited", async () => {
    covers = true;
    await mount();
    await openPicker();
    await show("Q4 Business Review");
    await click(trigger());
    decks[0]!.revision += 1;
    await openPicker();
    await show("Q4 Business Review");
    expect(coverRequests).toEqual(["q4", "q4"]);
  });

  it("keeps the icon when there is no picture or it cannot be decoded", async () => {
    covers = true;
    coverResponse = async () => new Response(null, { status: 204 });
    await mount();
    await openPicker();
    await show("Lakebase pitch");
    expect(coverIn("Lakebase pitch").querySelector("svg")).toBeTruthy();

    coverResponse = async () => new Response("broken");
    await show("Q4 Business Review");
    const image = coverIn("Q4 Business Review").querySelector("img")!;
    await react.act(async () => image.dispatchEvent(new Event("error")));
    expect(coverIn("Q4 Business Review").querySelector("svg")).toBeTruthy();
  });

  it("holds covers to two requests and drops rows that scroll away while waiting", async () => {
    covers = true;
    decks = ["a", "b", "c", "d"].map((id) => deck(id, `Deck ${id}`));
    const pending: Array<(response: Response) => void> = [];
    coverResponse = () => new Promise((resolve) => pending.push(resolve));
    await mount();
    await openPicker();
    for (const { title } of decks) await show(title);
    expect(coverRequests).toEqual(["a", "b"]);
    await show("Deck c", false);
    pending[0]!(new Response("jpeg"));
    await flush();
    expect(coverRequests).toEqual(["a", "b", "d"]);
    pending[1]!(new Response("jpeg"));
    pending[2]!(new Response("jpeg"));
    await flush();
  });

  it("requests nothing for trashed decks or when the plugin serves no covers", async () => {
    decks.push(deck("old", "Old kickoff", 7, { trashedAt: "2026-12-10T10:00:00.000Z" }));
    await mount();
    await openPicker();
    expect(reveal.size).toBe(0);
    covers = true;
    await mount({ deckId: "q4" });
    await click(byText("button", "Trash1"));
    expect(reveal.has(coverIn("Old kickoff"))).toBe(false);
    expect(coverRequests).toEqual([]);
  });
});

describe("host-owned deck picker", () => {
  it("lists decks, titles the trigger with the open deck, and anchors list requests to it", async () => {
    await mount();
    expect(trigger().textContent).toContain("Q4 Business Review");
    expect(calls[0]).toMatchObject({
      action: "deck.list",
      body: { includeTrashed: true },
    });
    expect(container.querySelector("iframe")?.getAttribute("src")).toBe(
      "/api/slides/host/editor?deck=q4&slide=1",
    );
    await openPicker();
    expect(rowButton("Lakebase pitch")).toBeTruthy();
    expect(rowButton("Lakebase pitch")!.textContent).toContain("5 slides");
  });

  it("selects another deck and tells the host", async () => {
    const changes: string[] = [];
    await mount({ onDeckChange: (id: string) => changes.push(id), deckId: "q4" });
    await openPicker();
    await click(rowButton("Lakebase pitch"));
    expect(changes).toEqual(["pitch"]);
  });

  it("renames with the freshly listed revision against the named deck", async () => {
    decks[1]!.revision = 9;
    await mount();
    await openPicker();
    await openRowMenu("Lakebase pitch");
    await click(byText('[role="menuitem"]', "Rename"));
    const input = document.querySelector<HTMLInputElement>(
      'input[aria-label="Name of Lakebase pitch"]',
    )!;
    await type(input, "Lakebase customer pitch");
    await press(input, "Enter");
    await flush();
    const rename = calls.find((call) => call.action === "deck.rename")!;
    expect(rename).toMatchObject({
      deck: "pitch",
      body: { name: "Lakebase customer pitch", baseRevision: 9 },
    });
    expect(rowButton("Lakebase customer pitch")).toBeTruthy();
  });

  it("moves a deck to the trash with undo instead of asking for confirmation", async () => {
    await mount();
    await openPicker();
    await openRowMenu("Lakebase pitch");
    await click(byText('[role="menuitem"]', "Move to trash"));
    expect(calls.find((call) => call.action === "deck.trash")?.body).toEqual({
      id: "pitch",
      baseRevision: 2,
    });
    expect(rowButton("Lakebase pitch")).toBeUndefined();
    expect(document.body.textContent).toContain("Moved \u201cLakebase pitch\u201d to trash");
    await click(byText("button", "Undo"));
    expect(calls.some((call) => call.action === "deck.restore")).toBe(true);
    expect(rowButton("Lakebase pitch")).toBeTruthy();
  });

  it("opens the next deck when the open one is trashed", async () => {
    const changes: string[] = [];
    await mount({ deckId: "q4", onDeckChange: (id: string) => changes.push(id) });
    await openPicker();
    await openRowMenu("Q4 Business Review");
    await click(byText('[role="menuitem"]', "Move to trash"));
    expect(changes).toEqual(["pitch"]);
  });

  it("deletes forever only from the trash view and only after a second selection", async () => {
    decks.push(deck("old", "Old kickoff", 7, { trashedAt: "2026-12-10T10:00:00.000Z" }));
    await mount();
    await openPicker();
    expect(rowButton("Old kickoff")).toBeUndefined();
    await click(byText("button", "Trash1"));
    await openRowMenu("Old kickoff");
    await click(byText('[role="menuitem"]', "Delete forever"));
    expect(calls.some((call) => call.action === "deck.remove")).toBe(false);
    await click(byText('[role="menuitem"]', "Confirm delete forever"));
    const removal = calls.find((call) => call.action === "deck.remove")!;
    expect(removal.body).toEqual({ id: "old", confirm: true, baseRevision: 7 });
    expect(removal.deck).toBe("q4");
  });

  it("creates with a suggested name and opens the new deck", async () => {
    const changes: string[] = [];
    await mount({ deckId: "q4", onDeckChange: (id: string) => changes.push(id) });
    await openPicker();
    await click(byText("button", "New presentation"));
    const input = document.querySelector<HTMLInputElement>('input[aria-label="New presentation"]')!;
    expect(input.value).toBe("Untitled presentation");
    await type(input, "Roadmap");
    await press(input, "Enter");
    await flush();
    expect(calls.find((call) => call.action === "deck.create")?.body).toEqual({ name: "Roadmap" });
    expect(changes).toContain("fresh");
  });

  it("refreshes and keeps the list on a stale revision", async () => {
    await mount();
    await openPicker();
    failNext = { status: 409, message: "Stale revision" };
    await openRowMenu("Lakebase pitch");
    await click(byText('[role="menuitem"]', "Make a copy"));
    expect(document.body.textContent).toContain("changed elsewhere");
    expect(rowButton("Lakebase pitch")).toBeTruthy();
  });

  it("does not claim the list is current when conflict recovery fails", async () => {
    await mount();
    await openPicker();
    failNext = { status: 409, message: "Stale revision", failRefresh: true };
    await openRowMenu("Lakebase pitch");
    await click(byText('[role="menuitem"]', "Make a copy"));
    expect(document.body.textContent).toContain("Could not refresh the list");
    expect(document.body.textContent).not.toContain("list is current");
  });

  it("waits for the editor to save before switching and stays when it cannot", async () => {
    const changes: string[] = [];
    await mount({ deckId: "q4", onDeckChange: (id: string) => changes.push(id) });
    const frame = container.querySelector("iframe")!;
    // The test DOM does not load frame documents, so the iframe gets a stand-in window.
    const frameWindow = {
      postMessage: (_message: unknown) => undefined,
    } as unknown as WindowProxy & MessageEventSource;
    Object.defineProperty(frame, "contentWindow", { configurable: true, value: frameWindow });
    const requests: Array<{ id: string; method: string }> = [];
    let reply: "ok" | "blocked" = "blocked";
    const scope = {
      instanceId: "mount-1",
      basePath: "/api/slides/host/",
      deckId: "q4",
      user: "local-editor",
    };
    const state = (saving: boolean) => ({
      ready: true,
      dirty: saving,
      saving,
      error: null,
      revision: 4,
    });
    const send = (data: unknown) => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data,
          origin: window.location.origin,
          source: frameWindow,
        }),
      );
    };
    Object.defineProperty(frameWindow, "postMessage", {
      configurable: true,
      value: (message: { id: string; method: string; type: string }) => {
        if (message.type !== "request") return;
        requests.push({ id: message.id, method: message.method });
        queueMicrotask(() =>
          send({
            channel: "dbx-slides",
            version: 1,
            scope,
            type: "response",
            id: message.id,
            status: reply,
            state: state(reply === "blocked"),
          }),
        );
      },
    });
    await react.act(async () =>
      send({ channel: "dbx-slides", version: 1, scope, type: "ready", state: state(true) }),
    );
    expect(container.querySelector('[role="status"]')?.textContent).toContain("Saving");

    await openPicker();
    await click(rowButton("Lakebase pitch"));
    expect(requests.map((request) => request.method)).toEqual(["prepare-navigation"]);
    expect(changes).toEqual([]);
    expect(document.body.textContent).toContain("have not saved, so it is still open");

    reply = "ok";
    await click(byText("button", "Retry save"));
    expect(requests).toHaveLength(2);
    expect(changes).toEqual(["pitch"]);
  });

  it("shows only a switcher when the embedded service owns file actions", async () => {
    fileActions = "native";
    const { SlidesProvider, SlidesDeckPicker, SlidesFrame } = await import("../index.ts");
    await react.act(async () =>
      root.render(
        react.createElement(SlidesProvider, {
          children: [
            react.createElement("header", { key: "h" }, react.createElement(SlidesDeckPicker)),
            react.createElement(SlidesFrame, { key: "f" }),
          ],
        }),
      ),
    );
    await flush();
    expect(calls[0]!.body).toEqual({});
    expect(container.querySelector("iframe")).toBeTruthy();
    await openPicker();
    expect(rowButton("Lakebase pitch")).toBeTruthy();
    expect(document.querySelector('[aria-label^="Actions for"]')).toBeNull();
    expect(byText("button", "New presentation")).toBeUndefined();
  });
});
