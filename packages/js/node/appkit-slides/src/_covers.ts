/**
 * First-slide images for the deck picker, rendered by the managed service's native
 * `render.slide` action.
 *
 * Each native render starts its own browser, so renders run one at a time, only while a
 * reader still waits, and only when the cover itself changed.
 *
 * @module
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import type { CacheManager } from "@databricks/appkit";
import { log, toError, untilAborted } from "@dbx-tools/shared-core";
import {
  SLIDES_SERVICE_PATHS,
  SLIDES_USER_HEADER,
  slidesServiceUrl,
} from "@dbx-tools/shared-slides";
import { z } from "zod";

const logger = log.logger("appkit/slides:covers");

const CACHE_NAMESPACE = "appkit-slides:cover:1";
const COVER_TTL_SECONDS = 30 * 24 * 60 * 60;
/** How long a refused render, such as a host without a browser, is remembered. */
const REFUSED_TTL_SECONDS = 10 * 60;
const RENDER_TIMEOUT_MS = 120_000;

const AppearanceSchema = z.enum(["light", "dark"]).optional().catch(undefined);

const CoverDocumentSchema = z
  .object({
    deck: z
      .looseObject({
        sections: z
          .array(z.looseObject({ slideIds: z.array(z.string()).describe("Slide ids in order.") }))
          .describe("Deck outline."),
        defaults: z.looseObject({ appearance: AppearanceSchema }).optional(),
        brand: z.looseObject({ appearance: AppearanceSchema }).optional(),
      })
      .describe("Native deck manifest."),
    slides: z
      .record(z.string(), z.looseObject({ skip: z.boolean().optional() }))
      .describe("Native slides by id."),
  })
  .describe("Fields of the native document that decide a deck's cover.");

const RenderResultSchema = z
  .object({ images: z.array(z.string().min(1)).min(1).describe("Rendered files on this host.") })
  .describe("Native `render.slide` answer.");

const StoredCoverSchema = z
  .object({ image: z.string().nullable().describe("Base64 JPEG, or null for a refused render.") })
  .describe("Cached cover.");

/** Service, trusted identity and deck a cover is read for. */
export interface CoverTarget {
  service: URL;
  user: string;
  deckId: string;
  /** Aborts when the reader disconnects or the plugin stops. */
  signal: AbortSignal;
}

/** Slide that represents a deck, with a digest of everything that decides its picture. */
export interface Cover {
  slideId: string;
  theme: "light" | "dark";
  digest: string;
}

interface CoverJob {
  waiting: number;
  result: Promise<Buffer | undefined>;
}

/** The native service does not list this deck for the caller. */
export class UnknownDeckError extends Error {}

/** Choose the first slide a viewer sees. Undefined for a deck without slides. */
export function coverOf(document: unknown): Cover | undefined {
  const { deck, slides } = CoverDocumentSchema.parse(document);
  const order = deck.sections.flatMap((section) => section.slideIds);
  const slideId = order.find((id) => slides[id] && !slides[id].skip) ?? order[0];
  if (slideId === undefined) return undefined;
  // Edits elsewhere in the deck change these fields without changing the cover.
  const { revision: _revision, updatedAt: _updatedAt, trashedAt: _trashedAt, ...look } = deck;
  // Native deck creation records an appearance. For an older deck without one, the native
  // default depends on its theme, which the document does not resolve, so use light.
  const theme = deck.defaults?.appearance ?? deck.brand?.appearance ?? "light";
  const digest = createHash("sha256")
    .update(JSON.stringify([slideId, theme, slides[slideId], look]))
    .digest("base64url");
  return { slideId, theme, digest };
}

/** Reads covers for authorized callers and shares one render lane between them. */
export class SlidesCovers {
  private readonly jobs = new Map<string, CoverJob>();
  private lane: Promise<unknown> = Promise.resolve();

  constructor(private readonly cache: () => Pick<CacheManager, "generateKey" | "get" | "set">) {}

  /** Read the caller's deck from the native service, which decides whether it is visible. */
  async describe(target: CoverTarget): Promise<Cover | undefined> {
    const response = await fetch(this.url(target, SLIDES_SERVICE_PATHS.document), {
      headers: { [SLIDES_USER_HEADER]: target.user },
      signal: target.signal,
    });
    if (response.status === 404) throw new UnknownDeckError("Unknown presentation");
    if (!response.ok) throw new Error(`Slides document request failed (${response.status}).`);
    return coverOf(await response.json());
  }

  /** JPEG of the cover, or undefined when the service cannot render it. */
  async image(target: CoverTarget, cover: Cover): Promise<Buffer | undefined> {
    const key = this.cache().generateKey(
      [CACHE_NAMESPACE, target.deckId, cover.digest],
      target.user,
    );
    const saved = StoredCoverSchema.safeParse(await this.cache().get(key));
    if (saved.success) {
      return saved.data.image === null ? undefined : Buffer.from(saved.data.image, "base64");
    }
    target.signal.throwIfAborted();
    const job = this.jobs.get(key) ?? this.enqueue(key, target, cover);
    job.waiting += 1;
    try {
      return await untilAborted(() => job.result, target.signal);
    } finally {
      job.waiting -= 1;
    }
  }

  private enqueue(key: string, target: CoverTarget, cover: Cover): CoverJob {
    const job: CoverJob = {
      waiting: 0,
      result: this.lane.then(async () => {
        try {
          return job.waiting > 0 ? await this.render(key, target, cover) : undefined;
        } finally {
          this.jobs.delete(key);
        }
      }),
    };
    this.jobs.set(key, job);
    this.lane = job.result.catch(() => undefined);
    return job;
  }

  private async render(
    key: string,
    target: CoverTarget,
    cover: Cover,
  ): Promise<Buffer | undefined> {
    // Shared by every waiting reader, so one reader leaving does not cancel it.
    const response = await fetch(this.url(target, `${SLIDES_SERVICE_PATHS.actions}/render.slide`), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: target.service.origin,
        [SLIDES_USER_HEADER]: target.user,
      },
      body: JSON.stringify({ slideIds: [cover.slideId], themes: [cover.theme], format: "jpg" }),
      signal: AbortSignal.timeout(RENDER_TIMEOUT_MS),
    });
    if (!response.ok) {
      logger.warn("slides cover render refused", { status: response.status });
      await this.store(key, null, REFUSED_TTL_SECONDS);
      return undefined;
    }
    const { images } = RenderResultSchema.parse(await response.json());
    const image = await readFile(images[0]!);
    // An edit during the wait or the render makes this a picture of a newer deck.
    const current = await this.describe({
      ...target,
      signal: AbortSignal.timeout(RENDER_TIMEOUT_MS),
    });
    if (current?.digest === cover.digest) {
      await this.store(key, image.toString("base64"), COVER_TTL_SECONDS);
    }
    return image;
  }

  private async store(key: string, image: string | null, ttl: number): Promise<void> {
    try {
      await this.cache().set(key, { image } satisfies z.infer<typeof StoredCoverSchema>, { ttl });
    } catch (error) {
      logger.warn("slides cover was not cached", { error: toError(error) });
    }
  }

  private url(target: CoverTarget, path: string): URL {
    const url = slidesServiceUrl(target.service, path);
    url.searchParams.set("deck", target.deckId);
    return url;
  }
}
