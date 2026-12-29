import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SLIDES_USER_HEADER } from "@dbx-tools/shared-slides";
import { coverOf, SlidesCovers, UnknownDeckError, type CoverTarget } from "../src/_covers.ts";

const document = (overrides: Record<string, unknown> = {}, title = "Hello") => ({
  deck: {
    title: "Deck",
    revision: 4,
    updatedAt: "2026-12-15T10:00:00.000Z",
    defaults: { appearance: "dark" },
    sections: [{ id: "main", slideIds: ["hidden", "title", "body"] }],
    ...overrides,
  },
  slides: { hidden: { skip: true }, title: { title }, body: { title: "Body" } },
});

const originalFetch = globalThis.fetch;
let directory: string;
let file: string;
let current: ReturnType<typeof document>;
let renders: Array<{ user: string | null; deck: string | null; body: unknown }>;
let respond: () => Promise<Response>;
let covers: SlidesCovers;
let stored: Map<string, unknown>;

const target = (user = "alice", deckId = "deck", signal = new AbortController().signal) =>
  ({
    service: new URL("http://127.0.0.1:4321/api/slides/host/"),
    user,
    deckId,
    signal,
  }) satisfies CoverTarget;

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "slides-covers-"));
  file = join(directory, "cover.jpg");
  await writeFile(file, "jpeg");
  current = document();
  renders = [];
  respond = async () => Response.json({ records: [], images: [file] });
  stored = new Map();
  covers = new SlidesCovers(() => ({
    generateKey: (parts, user) => JSON.stringify([user, ...parts]),
    get: async <T>(key: string) => (stored.get(key) as T) ?? null,
    set: async (key, value) => void stored.set(key, value),
  }));
  globalThis.fetch = (async (input: URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const user = headers.get(SLIDES_USER_HEADER);
    if (input.pathname === "/api/slides/host/api/document") {
      return user === "mallory" ? new Response("", { status: 404 }) : Response.json(current);
    }
    expect(input.pathname).toBe("/api/slides/host/api/actions/render.slide");
    expect(headers.get("origin")).toBe("http://127.0.0.1:4321");
    renders.push({
      user,
      deck: input.searchParams.get("deck"),
      body: JSON.parse(String(init?.body)),
    });
    return respond();
  }) as typeof fetch;
});

afterEach(async () => {
  globalThis.fetch = originalFetch;
  await rm(directory, { recursive: true, force: true });
});

describe("slides covers", () => {
  it("shows the first slide that is not skipped, in the deck's appearance", () => {
    expect(coverOf(document())).toMatchObject({ slideId: "title", theme: "dark" });
    expect(coverOf(document({ sections: [] }))).toBeUndefined();
  });

  it("changes the digest only when the cover can look different", () => {
    const digest = coverOf(document())!.digest;
    expect(coverOf(document({ revision: 9, updatedAt: "later" }))!.digest).toBe(digest);
    expect(coverOf(document({}, "Changed"))!.digest).not.toBe(digest);
    expect(coverOf(document({ theme: "night" }))!.digest).not.toBe(digest);
  });

  it("renders once for concurrent and later readers of the same user", async () => {
    const cover = (await covers.describe(target()))!;
    const images = await Promise.all([
      covers.image(target(), cover),
      covers.image(target(), cover),
    ]);
    images.push(await covers.image(target(), cover));
    expect(images.map(String)).toEqual(["jpeg", "jpeg", "jpeg"]);
    expect(renders).toEqual([
      {
        user: "alice",
        deck: "deck",
        body: { slideIds: ["title"], themes: ["dark"], format: "jpg" },
      },
    ]);
  });

  it("asks the service about every caller and never shares a stored image between users", async () => {
    const cover = (await covers.describe(target()))!;
    await covers.image(target(), cover);
    await expect(covers.describe(target("mallory"))).rejects.toBeInstanceOf(UnknownDeckError);
    await covers.image(target("bob"), cover);
    expect(renders.map(({ user }) => user)).toEqual(["alice", "bob"]);
  });

  it("runs one render at a time and skips decks nobody is waiting for", async () => {
    const cover = (await covers.describe(target()))!;
    const first = Promise.withResolvers<Response>();
    const started = Promise.withResolvers<void>();
    respond = () => {
      started.resolve();
      return first.promise;
    };
    const running = covers.image(target("alice", "one"), cover);
    await started.promise;
    const left = new AbortController();
    const abandoned = covers.image(target("alice", "two", left.signal), cover);
    const queued = covers.image(target("alice", "three"), cover);
    left.abort(new Error("closed"));
    await expect(abandoned).rejects.toThrow("closed");
    expect(renders.map(({ deck }) => deck)).toEqual(["one"]);
    respond = async () => Response.json({ images: [file] });
    first.resolve(Response.json({ images: [file] }));
    await Promise.all([running, queued]);
    expect(renders.map(({ deck }) => deck)).toEqual(["one", "three"]);
  });

  it("remembers a refused render instead of starting a browser again", async () => {
    respond = async () => Response.json({ error: { message: "No browser" } }, { status: 500 });
    const cover = (await covers.describe(target()))!;
    expect(await covers.image(target(), cover)).toBeUndefined();
    expect(await covers.image(target(), cover)).toBeUndefined();
    expect(renders).toHaveLength(1);
  });

  it("does not store a picture of a deck that changed while it rendered", async () => {
    const cover = (await covers.describe(target()))!;
    respond = async () => {
      current = document({}, "Edited");
      return Response.json({ images: [file] });
    };
    expect(String(await covers.image(target(), cover))).toBe("jpeg");
    expect(stored.size).toBe(0);
  });
});
