/**
 * Let a tool use an image the user attached without its bytes passing through the model.
 *
 * Only the prompt changes: each attached image gains a note naming a `file-ref:`, and
 * the bytes behind it are kept for the same caller until the reference expires.
 *
 * @module
 */
import { createHash } from "node:crypto";
import { createCache } from "@dbx-tools/cache";
import type { InputProcessor, ProcessLLMRequestArgs } from "@mastra/core/processors";

import { MASTRA_APPLICATION_USER_KEY } from "./request-context.ts";

/** References that name an attached image. */
export const ATTACHMENT_FILE_REFERENCE_PREFIX = "file-ref:attachment/";

const attachments = createCache({ ttl: "6h", maxEntries: 200 });

const keyFor = (reference: string, applicationUserId: string | null): string =>
  JSON.stringify([applicationUserId, reference]);

/** The `data:` URL behind one of this caller's attached images. */
export async function resolveAttachment(
  reference: string,
  applicationUserId: string | null,
): Promise<string | undefined> {
  if (!reference.startsWith(ATTACHMENT_FILE_REFERENCE_PREFIX)) return undefined;
  return (await attachments.get<string>(keyFor(reference, applicationUserId))) ?? undefined;
}

function dataUrl(data: unknown, mediaType: string): string | undefined {
  if (data instanceof Uint8Array) {
    return `data:${mediaType};base64,${Buffer.from(data).toString("base64")}`;
  }
  if (typeof data !== "string") return undefined;
  if (data.startsWith("data:")) return data;
  // A link stays a link; anything else is inline base64.
  return data.includes("://") ? undefined : `data:${mediaType};base64,${data}`;
}

/** Name every attached image so a tool that takes a file can be handed its reference. */
export const attachmentReferenceProcessor: InputProcessor = {
  id: "attachment-references",
  async processLLMRequest({ prompt, requestContext }: ProcessLLMRequestArgs) {
    const identity = requestContext?.get(MASTRA_APPLICATION_USER_KEY);
    if (typeof identity !== "string" && identity !== null) return undefined;
    let changed = false;
    const next = await Promise.all(
      prompt.map(async (message) => {
        if (message.role !== "user") return message;
        const content: typeof message.content = [];
        for (const part of message.content) {
          content.push(part);
          if (part.type !== "file" || !part.mediaType.startsWith("image/")) continue;
          const url = dataUrl(part.data, part.mediaType);
          if (!url) continue;
          const hash = createHash("sha256").update(url).digest("hex").slice(0, 24);
          const reference = `${ATTACHMENT_FILE_REFERENCE_PREFIX}${hash}`;
          await attachments.set(keyFor(reference, identity), url);
          content.push({
            type: "text",
            text: `[Attached image ${part.filename ?? ""}: pass "${reference}" to a tool that takes a file]`,
          });
          changed = true;
        }
        return { ...message, content };
      }),
    );
    return changed ? { prompt: next } : undefined;
  },
};
