import { isToolUIPart, type UIMessage } from "ai";

const joinTextParts = (parts: UIMessage["parts"]): string => {
  let text = "";
  let separatedByNonText = false;

  for (const part of parts) {
    if (part.type !== "text") {
      if (text.length > 0) separatedByNonText = true;
      continue;
    }

    if (part.text.length === 0) continue;

    if (separatedByNonText && !/\s$/u.test(text) && !/^\s/u.test(part.text)) {
      text += "\n\n";
    }

    text += part.text;
    separatedByNonText = false;
  }

  return text;
};

/** Join visible message text without collapsing boundaries occupied by non-text parts. */
export const messageTextFromParts = (parts: UIMessage["parts"]): string => joinTextParts(parts);

/** Index of the last native tool part; preceding text is turn commentary. */
export function lastToolPartIndex(parts: UIMessage["parts"]): number {
  for (let index = parts.length - 1; index >= 0; index -= 1) {
    if (isToolUIPart(parts[index]!)) return index;
  }
  return -1;
}

/**
 * Split model-visible prose from commentary emitted before a later tool call.
 *
 * Providers label both as native text. Tool ordering is the only reliable
 * distinction available without guessing from wording: text followed by a tool
 * belongs in activity, while text after the last tool remains the answer.
 */
export function assistantTextSections(parts: UIMessage["parts"]): {
  answer: string;
  commentary: string;
} {
  const lastTool = lastToolPartIndex(parts);
  return {
    answer: joinTextParts(parts.slice(lastTool + 1)),
    commentary: lastTool < 0 ? "" : joinTextParts(parts.slice(0, lastTool)),
  };
}
