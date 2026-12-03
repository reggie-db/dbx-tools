/**
 * Retry model steps that end a turn without an answer.
 *
 * Reasoning models served through Databricks occasionally close a step with
 * `finish_reason: "stop"`, no text, and no tool calls, usually right after a
 * round of tool results. Mastra treats that as a finished turn, so the chat
 * shows the tool calls and then nothing. This output processor uses Mastra's
 * native step retry (`abort(reason, { retry: true })`), which re-runs the step
 * with the reason as feedback, so the model gets another chance to answer.
 *
 * @module
 */
import type { Logger } from "@dbx-tools/shared-core";
import type { OutputProcessor } from "@mastra/core/processors";

/** Retries allowed for one turn before an empty answer becomes an explicit error. */
export const EMPTY_ANSWER_RETRY_LIMIT = 3;

/**
 * Agent-level `maxProcessorRetries`. Mastra only honors processor retries when
 * this is set, and an explicit value also caps its error processors, whose
 * implicit default is 3, so keep that default rather than lowering it.
 */
export const AGENT_MAX_PROCESSOR_RETRIES = Math.max(3, EMPTY_ANSWER_RETRY_LIMIT);

/** Feedback the retried step receives in place of its empty answer. */
export const EMPTY_ANSWER_RETRY_FEEDBACK =
  "Your previous response was empty. Reply to the user's latest message now, using the conversation and any tool results above.";

/** Error surfaced when every retry still ends without an answer. */
export const EMPTY_ANSWER_FAILURE_MESSAGE =
  "The model repeatedly finished without an answer. Retry the response or choose another model.";

/** Output processor that retries a terminal step with neither text nor tool calls. */
export function emptyAnswerRetryProcessor(logger: Logger): OutputProcessor {
  return {
    id: "empty-answer-retry",
    processOutputStep({
      abort,
      finishReason,
      messageList,
      retryCount,
      stepNumber,
      text,
      toolCalls,
    }) {
      if (finishReason !== "stop" || text?.trim() || (toolCalls?.length ?? 0) > 0) {
        return messageList;
      }
      if (retryCount >= EMPTY_ANSWER_RETRY_LIMIT) {
        logger.error("model ended the turn without an answer after retries", {
          retryCount,
          stepNumber,
        });
        return abort(EMPTY_ANSWER_FAILURE_MESSAGE);
      }
      logger.warn("model ended the turn without an answer; retrying the step", {
        retryCount,
        stepNumber,
      });
      return abort(EMPTY_ANSWER_RETRY_FEEDBACK, { retry: true });
    },
  };
}
