/**
 * Wire contracts shared by live topic notifications and persisted replay.
 *
 * @module
 */

import { isSerializableValue, type SerializableValue } from "@dbx-tools/shared-core";
import { z } from "zod";

const serializableValue = z
  .custom<SerializableValue>(isSerializableValue)
  .describe("A value accepted by shared-core's lossless JSON round-trip validator.");

/** Context carried with a topic message. */
export const TopicMetadataSchema = z
  .record(z.string(), serializableValue)
  .describe("Caller and publisher context indexed by metadata key.");
/** Context carried with a topic message. */
export type TopicMetadata = z.infer<typeof TopicMetadataSchema>;

/** The canonical notification and persisted-message envelope. */
export const TopicMessageSchema = z
  .object({
    id: z.string().describe("Publisher-generated message identity, not an ordering key."),
    topic: z.string().describe("Topic used to select subscribers."),
    type: z.string().describe("Caller-chosen event name."),
    metadata: TopicMetadataSchema.describe("Automatic context merged with caller metadata."),
    body: serializableValue.describe("The caller's losslessly serializable payload."),
    publishedAt: z.string().describe("Publish time from the publisher's clock."),
  })
  .describe("A topic envelope; unknown envelope keys are stripped and payload keys are preserved.");
/** A validated envelope; the caller must validate any narrower body contract. */
export type TopicMessage<TBody extends SerializableValue = SerializableValue> = Omit<
  z.infer<typeof TopicMessageSchema>,
  "body"
> & { body: TBody };

/** Persistence table and grant tier. */
export const TopicPersistenceScopeSchema = z
  .enum(["open", "restricted"])
  .describe("The persistence table and authorization tier.");
/** Persistence table and grant tier. */
export type TopicPersistenceScope = z.infer<typeof TopicPersistenceScopeSchema>;

/** Version of the pointer notification protocol. */
export const POINTER_VERSION = 1;

/** Decoded pointer routing information. */
export const TopicPointerSchema = z
  .object({
    scope: TopicPersistenceScopeSchema.describe("Persistence tier containing the message."),
    topic: TopicMessageSchema.shape.topic.describe("Topic of the referenced envelope."),
    id: TopicMessageSchema.shape.id.describe("Identity of the referenced envelope."),
    sequence: z.string().describe("PostgreSQL sequence encoded as text."),
  })
  .describe("Routing information for a persisted message without its body.");
/** Decoded pointer routing information. */
export type TopicPointer = z.infer<typeof TopicPointerSchema>;

/** Versioned pointer carried by PostgreSQL NOTIFY. */
export const TopicPointerNotificationSchema = TopicPointerSchema.extend({
  v: z.literal(POINTER_VERSION).describe("Pointer protocol version."),
}).describe("A versioned pointer notification; foreign versions are rejected.");

/** Opaque replay cursor contents before base64url encoding. */
export const TopicHistoryCursorSchema = z
  .tuple([
    TopicPersistenceScopeSchema.describe("Persistence tier the cursor belongs to."),
    z
      .string()
      .regex(/^\d+$/)
      .describe("A nonnegative PostgreSQL sequence encoded as decimal text."),
  ])
  .describe("Replay position scoped to its persistence tier.");

/** Persisted envelope with replay and expiry information. */
export const StoredTopicMessageSchema = z
  .object({
    cursor: z.string().describe("Opaque cursor for continuing after this message."),
    expiresAt: z
      .string()
      .nullable()
      .describe("ISO expiry timestamp, or null when expiry is disabled."),
    scope: TopicPersistenceScopeSchema.describe("Persistence tier containing this message."),
    message: TopicMessageSchema.describe("The validated persisted envelope."),
  })
  .describe("One persisted topic message and its replay metadata.");
/** Persisted envelope with an optionally narrowed, caller-validated body. */
export type StoredTopicMessage<TBody extends SerializableValue = SerializableValue> = Omit<
  z.infer<typeof StoredTopicMessageSchema>,
  "message"
> & { message: TopicMessage<TBody> };

/** A page of persisted topic messages. */
export const TopicHistoryPageSchema = z
  .object({
    messages: z.array(StoredTopicMessageSchema).describe("Messages in sequence order."),
    nextCursor: z.string().optional().describe("Cursor for the next page, when the page is full."),
  })
  .describe("A cursor-paginated topic history response.");
/** A history page with optionally narrowed, caller-validated message bodies. */
export type TopicHistoryPage<TBody extends SerializableValue = SerializableValue> = Omit<
  z.infer<typeof TopicHistoryPageSchema>,
  "messages"
> & { messages: StoredTopicMessage<TBody>[] };
