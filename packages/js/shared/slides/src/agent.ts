/** Inputs for agent access to native slides HTTP actions. */
import { z } from "zod";

/** Select a deck using the native id, never a filesystem path. */
export const SlidesDeckSelectionSchema = z
  .strictObject({
    deckId: z
      .string()
      .min(1)
      .optional()
      .describe("Deck id returned by slides.list_decks; omitted selects the service default."),
  })
  .describe("Native deck selection for an agent operation.");
export type SlidesDeckSelection = z.infer<typeof SlidesDeckSelectionSchema>;

/** Retrieve the owning service's current schema before invoking an action. */
export const SlidesActionSelectionSchema = SlidesDeckSelectionSchema.extend({
  action: z
    .string()
    .regex(/^[a-zA-Z][a-zA-Z0-9]*\.[a-zA-Z][a-zA-Z0-9]*$/)
    .describe(
      "Native action id, for example deck.info, slide.list, slide.get, slide.update, slide.skip, text.replaceAll, or deck.rename.",
    ),
}).describe("One native HTTP action and deck selection.");
export type SlidesActionSelection = z.infer<typeof SlidesActionSelectionSchema>;

/** The native action's input schema remains authoritative. */
export const SlidesActionCallSchema = SlidesActionSelectionSchema.extend({
  input: z
    .record(z.string(), z.unknown())
    .describe(
      "Input object matching the native action contract. Read its schema first; writes usually require the current baseRevision.",
    ),
}).describe("Input dispatched to the native slides action validator.");
export type SlidesActionCall = z.infer<typeof SlidesActionCallSchema>;

/** Only routing capabilities are inspected locally; native schemas pass through unchanged. */
export const SlidesActionCapabilitySchema = z
  .object({
    implemented: z.boolean().describe("Whether this native server registered the action."),
    mutates: z.boolean().describe("Whether the native action changes deck state."),
  })
  .passthrough()
  .describe("Native HTTP action capability response.");
