/** Native deck actions the host-owned picker invokes through the AppKit proxy. */
import { z } from "zod";
import { SLIDES_ROUTES, SLIDES_SERVICE_PATHS, slidesServiceUrl } from "./browser.ts";

/** One deck row as returned by the native `deck.list` action. */
export const SlidesDeckSchema = z
  .object({
    id: z.string().min(1).describe("Deck identifier accepted by the external host."),
    title: z.string().min(1).describe("Deck title shown by the picker."),
    slides: z.number().int().nonnegative().describe("Number of slides in the deck."),
    revision: z
      .number()
      .int()
      .nonnegative()
      .describe("Current document revision; later writes must echo it as `baseRevision`."),
    updatedAt: z.string().describe("ISO time of the last edit, or an empty string when unknown."),
    trashedAt: z
      .string()
      .min(1)
      .optional()
      .describe("ISO time the deck moved to the trash. Present only for trashed decks."),
  })
  .strip()
  .describe("Deck summary returned by the external deck-list action.");
export type SlidesDeck = z.infer<typeof SlidesDeckSchema>;

/** Native deck-list response from the external slides host. */
export const SlidesDecksSchema = z
  .array(SlidesDeckSchema)
  .describe("Slides available to the current external-host identity.");

/** Native deck actions the picker may call. Everything else stays behind the embedded editor. */
export const SLIDES_DECK_ACTIONS = [
  "deck.list",
  "deck.create",
  "deck.copy",
  "deck.rename",
  "deck.trash",
  "deck.restore",
  "deck.remove",
] as const;
/** Validates a deck action id against {@link SLIDES_DECK_ACTIONS}. */
export const SlidesDeckActionSchema = z
  .enum(SLIDES_DECK_ACTIONS)
  .describe("Native deck action id accepted by the AppKit actions route.");
export type SlidesDeckAction = z.infer<typeof SlidesDeckActionSchema>;

const baseRevision = z
  .number()
  .int()
  .nonnegative()
  .describe("Revision the caller read; a stale value is rejected with 409.");

const SlidesTrashStateSchema = z
  .object({
    id: z.string().min(1),
    trashedAt: z.string().nullable(),
    revision: z.number().int().nonnegative(),
  })
  .strip();

/** Input and output contracts for each allowlisted native deck action. */
export const SLIDES_DECK_ACTION_SCHEMAS = {
  "deck.list": {
    input: z.strictObject({
      includeTrashed: z.boolean().optional().describe("Also list decks in the trash."),
    }),
    output: SlidesDecksSchema,
  },
  "deck.create": {
    input: z.strictObject({
      name: z.string().min(1).describe("Title of the new deck."),
      from: z
        .string()
        .min(1)
        .optional()
        .describe("Template id. The deployment default when absent."),
      id: z.string().min(1).optional().describe("Deck id. Derived from the name when absent."),
    }),
    output: z
      .object({
        deckId: z.string().min(1),
        title: z.string().min(1),
        revision: z.number().int().nonnegative(),
      })
      .strip(),
  },
  "deck.copy": {
    input: z.strictObject({
      id: z.string().min(1).describe("Deck to copy."),
      name: z.string().min(1).describe("Title of the copy."),
      baseRevision,
    }),
    output: z
      .object({
        deckId: z.string().min(1),
        title: z.string().min(1),
        revision: z.number().int().nonnegative(),
      })
      .strip(),
  },
  "deck.rename": {
    input: z.strictObject({ name: z.string().min(1).describe("New title."), baseRevision }),
    output: z
      .object({ title: z.string().min(1), revision: z.number().int().nonnegative() })
      .strip(),
  },
  "deck.trash": {
    input: z.strictObject({ id: z.string().min(1), baseRevision }),
    output: SlidesTrashStateSchema,
  },
  "deck.restore": {
    input: z.strictObject({ id: z.string().min(1), baseRevision }),
    output: SlidesTrashStateSchema,
  },
  "deck.remove": {
    input: z.strictObject({
      id: z.string().min(1),
      confirm: z.literal(true).describe("The caller confirmed the irreversible deletion."),
      baseRevision,
    }),
    output: z.object({ id: z.string().min(1), removed: z.literal(true) }).strip(),
  },
} as const satisfies Record<SlidesDeckAction, { input: z.ZodType; output: z.ZodType }>;
/** Request body accepted by one native deck action. */
export type SlidesDeckActionInput<A extends SlidesDeckAction> = z.input<
  (typeof SLIDES_DECK_ACTION_SCHEMAS)[A]["input"]
>;
/** Validated response of one native deck action. */
export type SlidesDeckActionOutput<A extends SlidesDeckAction> = z.output<
  (typeof SLIDES_DECK_ACTION_SCHEMAS)[A]["output"]
>;

/** Error body the native HTTP surface returns for every refused action. */
export const SlidesActionErrorSchema = z
  .object({
    error: z
      .object({
        name: z.string().optional(),
        status: z.number().int().optional(),
        message: z.string(),
        currentRevision: z.number().int().nonnegative().optional(),
      })
      .strip(),
  })
  .strip()
  .describe(
    "Native action refusal. A stale `baseRevision` returns status 409 with the current one.",
  );
export type SlidesActionError = z.infer<typeof SlidesActionErrorSchema>;

/** Same-origin AppKit endpoint that forwards one allowlisted native deck action. */
export function slidesActionUrl(
  basePath: string,
  action: SlidesDeckAction,
  deckId?: string,
): string {
  const url = `${basePath.replace(/\/+$/, "")}${SLIDES_ROUTES.actions}/${action}`;
  return deckId ? `${url}?deck=${encodeURIComponent(deckId)}` : url;
}

/** Native action URL that preserves query values already present on `serviceUrl`. */
export function slidesServiceActionUrl(
  serviceUrl: string | URL,
  action: SlidesDeckAction,
  deckId?: string,
): URL {
  const url = slidesServiceUrl(serviceUrl, `${SLIDES_SERVICE_PATHS.actions}/${action}`);
  if (deckId) url.searchParams.set("deck", deckId);
  else url.searchParams.delete("deck");
  return url;
}
