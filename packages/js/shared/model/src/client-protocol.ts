/** Model request and response protocols. */
import { z } from "zod";

export const ClientProtocolSchema = z
  .enum(["openai-responses", "openai-chat", "anthropic-messages", "openai-embeddings"])
  .describe("Client protocol for model requests and response observation.");

export type ClientProtocol = z.infer<typeof ClientProtocolSchema>;
