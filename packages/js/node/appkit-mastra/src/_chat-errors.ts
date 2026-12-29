/** Development-only error rendering at the chat serialization boundary. @module */
import { inspect } from "node:util";
import { getErrorFromUnknown } from "@mastra/core/error";
import { safeStringify } from "@mastra/core/utils";

// These fields carry credentials, unlike diagnostic fields such as requestId or totalTokens.
const credentialField =
  /^(?:authorization|proxyauthorization|cookie|setcookie|credential|credentials|(?:.*)(?:password|secret|token|apikey|privatekey))$/i;
const normalizeField = (key: string) => key.replace(/[^a-z0-9]/gi, "");
const REDACTED = "[REDACTED]";

/** Production text for a turn that failed. */
export const RESPONSE_FAILED_TEXT = "The response could not be completed.";

/**
 * Production text for one failed tool call. The turn continues, and the model
 * receives the native error even though the browser does not.
 */
export const TOOL_FAILED_TEXT =
  "This step failed. The assistant received the details and can correct the request or try another way.";

/** Preserve native error serialization, including causes, stacks, and provider fields. */
export function developmentChatErrorText(error: unknown): string {
  const secrets = Object.entries(process.env)
    .filter(
      ([key, value]) => credentialField.test(normalizeField(key)) && value && value.length >= 4,
    )
    .map(([, value]) => value!)
    .sort((first, second) => second.length - first.length);
  const redactText = (value: string) => {
    for (const secret of secrets) value = value.replaceAll(secret, REDACTED);
    return value
      .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/\-=]+/gi, `$1 ${REDACTED}`)
      .replace(/\bdapi[a-f0-9]{16,}\b/gi, REDACTED)
      .replace(
        /([?&](?:access_token|refresh_token|api_key|token|secret|password)=)[^&#\s"']+/gi,
        `$1${REDACTED}`,
      )
      .replace(/(https?:\/\/)[^/\s@]+:[^/\s@]+@/gi, `$1${REDACTED}@`);
  };
  try {
    // Mastra owns error normalization and cycle-safe JSON; this boundary adds only
    // credential policy, not a second error shape or a diagnostic event store.
    const native = getErrorFromUnknown(error);
    const serialized = safeStringify({ ...native.toJSON(), stack: native.stack });
    const redact = (key: string, value: unknown): unknown => {
      if (credentialField.test(normalizeField(key))) return REDACTED;
      if (typeof value !== "string") return value;
      try {
        // Provider responseBody / requestBodyValues may contain serialized JSON.
        const parsed: unknown = JSON.parse(value);
        if (parsed && typeof parsed === "object") return JSON.stringify(parsed, redact);
      } catch {}
      return redactText(value);
    };
    return JSON.stringify(JSON.parse(serialized), redact, 2);
  } catch {
    // An upstream custom toJSON or malformed cause graph must not mask the failure.
    // Do not inspect arbitrary properties here: that would bypass field redaction.
    return redactText(
      inspect(
        error instanceof Error
          ? { name: error.name, message: error.message, stack: error.stack }
          : String(error),
        { depth: null, customInspect: false, getters: false, maxStringLength: null },
      ),
    );
  }
}
