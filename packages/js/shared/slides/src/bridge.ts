/** Version 1 postMessage bridge published by the embedded dbx-slides editor. */
import { z } from "zod";

/** Channel name carried by every bridge message. */
export const SLIDES_BRIDGE_CHANNEL = "dbx-slides";
/** Bridge protocol version this package speaks. */
export const SLIDES_BRIDGE_VERSION = 1;

/** Identity of one editor mount. Requests must echo it exactly. */
export const SlidesBridgeScopeSchema = z
  .strictObject({
    instanceId: z.string().min(1).describe("New id for each editor mount."),
    basePath: z.string().describe("Base path the editor is served from."),
    deckId: z.string().min(1).describe("Deck the editor has open."),
    user: z.string().min(1).describe("Identity the editor writes as."),
  })
  .describe("Editor mount scope received in the `ready` event.");
export type SlidesBridgeScope = z.infer<typeof SlidesBridgeScopeSchema>;

/** Save state the editor reports. */
export const SlidesBridgeStateSchema = z
  .object({
    ready: z.boolean().describe("False until a document has loaded."),
    dirty: z.boolean().describe("Held text, queued writes, or failed writes remain."),
    saving: z.boolean().describe("Writes are queued or in flight."),
    error: z.string().nullable().describe("Last save failure, if any."),
    revision: z.number().nullable().describe("Last revision the editor read."),
  })
  .describe("Save state of the embedded editor.");
export type SlidesBridgeState = z.infer<typeof SlidesBridgeStateSchema>;

const envelope = {
  channel: z.literal(SLIDES_BRIDGE_CHANNEL),
  version: z.literal(SLIDES_BRIDGE_VERSION),
  scope: SlidesBridgeScopeSchema,
};

/** Message the editor sends without being asked. */
export const SlidesBridgeEventSchema = z
  .object({ ...envelope, type: z.enum(["ready", "state"]), state: SlidesBridgeStateSchema })
  .describe("Editor `ready` and `state` event.");
export type SlidesBridgeEvent = z.infer<typeof SlidesBridgeEventSchema>;

/** Terminal outcome of a bridge request. */
export const SlidesBridgeStatusSchema = z
  .enum(["ok", "blocked", "cancelled", "busy"])
  .describe("Request outcome. Only `ok` means it is safe to leave the deck.");
export type SlidesBridgeStatus = z.infer<typeof SlidesBridgeStatusSchema>;

/** Reply to a bridge request. */
export const SlidesBridgeResponseSchema = z
  .object({
    ...envelope,
    type: z.literal("response"),
    id: z.string().min(1),
    status: SlidesBridgeStatusSchema,
    state: SlidesBridgeStateSchema,
  })
  .describe("Editor reply to a `request` message.");
export type SlidesBridgeResponse = z.infer<typeof SlidesBridgeResponseSchema>;

/** Parse an editor-originated message, or undefined for anything else. */
export function parseSlidesBridgeMessage(
  value: unknown,
): SlidesBridgeEvent | SlidesBridgeResponse | undefined {
  const event = SlidesBridgeEventSchema.safeParse(value);
  if (event.success) return event.data;
  const response = SlidesBridgeResponseSchema.safeParse(value);
  return response.success ? response.data : undefined;
}

/** Build a request the editor accepts. `prepare-navigation` flushes pending saves. */
export function slidesBridgeRequest(
  id: string,
  scope: SlidesBridgeScope,
  method: "get-state" | "prepare-navigation",
) {
  return {
    channel: SLIDES_BRIDGE_CHANNEL,
    version: SLIDES_BRIDGE_VERSION,
    type: "request",
    id,
    scope,
    method,
  } as const;
}

/** Build the request that abandons a pending reply without undoing submitted writes. */
export function slidesBridgeCancel(id: string, scope: SlidesBridgeScope) {
  return {
    channel: SLIDES_BRIDGE_CHANNEL,
    version: SLIDES_BRIDGE_VERSION,
    type: "cancel",
    id,
    scope,
  } as const;
}
