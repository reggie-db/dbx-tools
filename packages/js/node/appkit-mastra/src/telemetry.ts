/** Public chat-trace extension points. @module */

export {
  attachChatTurnTelemetry,
  recordActiveTraceTag,
  recordActiveTraceTags,
} from "./_telemetry.ts";
export type { ChatTraceTagValue, ChatTurnTelemetryOptions } from "./_telemetry.ts";
