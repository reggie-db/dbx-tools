/**
 * The `send_email` Mastra tool: human approval is required by default, with an
 * optional Mastra-native conditional approval function for caller-owned policy.
 * Once allowed, the sender is resolved (explicit `from` config, else derived
 * from the on-behalf-of user's email) and the message is dispatched through
 * the shared SMTP transport.
 *
 * The sender derivation reads the signed-in user from the request context, or
 * from AppKit's user scope outside a Mastra turn. That user's local part seeds
 * the address (see {@link deriveSenderAddress}).
 *
 * The dispatch itself goes through the executor the plugin installs on the
 * shared runtime, so a send from this tool picks up the same retry / timeout /
 * telemetry chain as one from the AppKit tool. In a Mastra app with no AppKit
 * plugin registered the send still runs, just without interceptors.
 *
 * @module
 */

import { resolveCaller } from "@dbx-tools/appkit";
import { log, toDescription } from "@dbx-tools/shared-core";
import {
  type EmailMessage,
  type EmailResult,
  emailMessageSchema,
  emailResultSchema,
} from "@dbx-tools/shared-email";
import { createTool, type ToolAction } from "@mastra/core/tools";
import { resolveSenderAddress } from "./sender.ts";
import { getEmailRuntime, sendEmail } from "./transport.ts";

const logger = log.logger("email/tool/send-email");

/**
 * The model-facing description of the send capability, shared by the Mastra
 * {@link emailTool} and the AppKit `email.send` tool so both agents get the
 * same guidance about approval and scope.
 */
export const SEND_EMAIL_DESCRIPTION = toDescription(`
  Send an email on the user's behalf. Pass one or more recipient
  addresses (with optional cc / bcc and file attachments), a subject,
  and a body; the configured approval policy runs before it goes out.
  Use it only when the user
  explicitly asks to send / forward / share something via email -
  never autonomously. Compose whatever subject and body best fulfill
  the user's request; the configured React Email template handles the
  responsive layout, rich presentation, and brand styling.
`);

/** Options accepted by {@link emailTool}. */
export interface EmailToolOptions {
  /**
   * Override the tool id. Defaults to `"send_email"`; the chat UI's
   * approval gate keys off this id, so keep it unless you also teach
   * the client about the new name.
   */
  id?: string;
  /**
   * Mastra-native static or per-call approval predicate. Defaults to `true`.
   * Use a function or Classifier-backed policy to allow low-risk calls while
   * retaining human review for uncertain ones.
   */
  requireApproval?: ToolAction<EmailMessage, EmailResult>["requireApproval"];
}

/**
 * Build the approval-gated `send_email` tool. Spread it into the agents
 * that should be able to draft mail; it is intentionally not installed
 * everywhere.
 *
 * @example
 * ```ts
 * import { emailTool } from "@dbx-tools/email";
 * import { createAgent } from "@dbx-tools/appkit-mastra";
 *
 * const support = createAgent({
 *   instructions: "...",
 *   tools: () => ({ send_email: emailTool() }),
 * });
 * ```
 */
export function emailTool(opts: EmailToolOptions = {}) {
  return createTool({
    id: opts.id ?? "send_email",
    description: SEND_EMAIL_DESCRIPTION,
    inputSchema: emailMessageSchema,
    outputSchema: emailResultSchema,
    requireApproval: opts.requireApproval ?? true,
    execute: async (input, context) => {
      const message = emailMessageSchema.parse(input);
      const { config } = getEmailRuntime();
      // Only the user's address is needed, so an expired credential still sends.
      const { userEmail } = resolveCaller(context?.requestContext, { policy: "obo-preferred" });
      const from = resolveSenderAddress(config, userEmail);
      const result = await sendEmail(message, from, context?.abortSignal);
      logger.info("sent", {
        to: result.recipient,
        from: result.from,
        ...(result.messageId ? { messageId: result.messageId } : {}),
      });
      return result;
    },
  });
}
