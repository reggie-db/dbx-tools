/**
 * Adapt WHATWG cancellation into the legacy Databricks SDK context shape.
 *
 * @module
 */

import { type CancellationToken, Context } from "@databricks/sdk-experimental";
import { tieAbortSignal } from "@dbx-tools/shared-core";

/** Either an SDK `Context` or a WHATWG `AbortSignal`. */
export type ContextLike = Context | AbortSignal;

/** Adapt an SDK context or return an existing WHATWG signal. */
export function toAbortSignal(input: ContextLike | undefined): AbortSignal | undefined {
  if (!input || input instanceof AbortSignal) return input;
  const token = input.cancellationToken;
  if (!token) return undefined;
  const controller = new AbortController();
  if (token.isCancellationRequested) {
    controller.abort();
  } else {
    token.onCancellationRequested((reason) => controller.abort(reason));
  }
  return controller.signal;
}

/** Wrap a `Context` or `AbortSignal` as an SDK `Context`. */
export function toContext(input: ContextLike): Context;
/** Derive an SDK `Context` from `controller.signal` and an optional parent. */
export function toContext(controller: AbortController, input?: ContextLike): Context;
export function toContext(source: AbortController | ContextLike, input?: ContextLike): Context {
  if (!(source instanceof AbortController)) {
    if (source instanceof Context) return source;
    return new Context({ cancellationToken: signalToCancellationToken(source) });
  }
  if (input instanceof AbortSignal) {
    tieAbortSignal(source, input);
  } else if (input instanceof Context) {
    const token = input.cancellationToken;
    if (token) tieCancellationToken(source, token);
    const merged = input.copy();
    merged.setItems({ cancellationToken: signalToCancellationToken(source.signal) });
    return merged;
  }
  return new Context({ cancellationToken: signalToCancellationToken(source.signal) });
}

function signalToCancellationToken(signal: AbortSignal): CancellationToken {
  return {
    get isCancellationRequested() {
      return signal.aborted;
    },
    onCancellationRequested(callback) {
      if (signal.aborted) {
        callback(signal.reason);
        return;
      }
      signal.addEventListener("abort", () => callback(signal.reason), { once: true });
    },
  };
}

function tieCancellationToken(controller: AbortController, token: CancellationToken): void {
  if (token.isCancellationRequested) {
    controller.abort();
    return;
  }
  token.onCancellationRequested((reason) => controller.abort(reason));
}
