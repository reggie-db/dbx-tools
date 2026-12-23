/** Native Databricks HTTP observation. Never publish OpenCode, profile or workspace identifiers. */
import { randomUUID } from "node:crypto";
import { channel } from "node:diagnostics_channel";
import { classifyModelFailure, ModelEvents, observeModelUsage } from "@dbx-tools/model";
import {
  MODEL_EVENT_VERSION,
  type ModelEvent,
  type ModelUsageReport,
} from "@dbx-tools/shared-model";
import type { SessionHttpRequest, SessionHttpResponse } from "@opencode/plugin/promise/session";

const inference = channel(`dbx-tools:opencode:inference:v${MODEL_EVENT_VERSION}`);
const routing = channel(`dbx-tools:opencode:routing:v${MODEL_EVENT_VERSION}`);
type Target = Pick<
  Extract<ModelEvent, { type: "attempt.started" }>,
  "actualModel" | "profileIndex"
>;
interface Step {
  readonly requestId: string;
  readonly requestedModel: string;
  readonly selectionSource: "automatic" | "explicit";
  readonly start: number;
  attempt: number;
  active?: Dispatch;
}
interface Dispatch {
  readonly step: Step;
  readonly target: Target;
  readonly start: number;
  readonly attempt: number;
  status?: number;
  done?: boolean;
}

/** A plugin location owns one feed. Consumer registration can change without reloading models. */
export class OpenCodeEvents {
  private readonly feed = new ModelEvents(true);
  private readonly decisions = new ModelEvents(true);
  private readonly primary = new Map<string, Step>();
  private readonly pending = new WeakMap<Request, Dispatch>();
  private readonly selectors = new Map<string, { id: string; gate?: true | (() => void) }>();
  private readonly previous = new Map<string, Target>();
  private readonly transitions = new WeakMap<ModelEvent, Target>();

  constructor() {
    this.listen(this.feed, inference);
    this.listen(this.decisions, routing);
  }

  private listen(feed: ModelEvents, destination: typeof inference) {
    feed.subscribe((event) => {
      const previous = this.transitions.get(event);
      if (destination.hasSubscribers) destination.publish({ event, previous });
      if (event.type === "gap") this.listen(feed, destination);
    });
  }

  select(session: string, selector: string | undefined): void {
    if (selector && inference.hasSubscribers) this.selectors.set(session, { id: selector });
    else this.selectors.delete(session);
  }

  /** Either HTTP hook may run first. Only count a real dispatch once both agree. */
  allow(session: string, allowed: boolean): void {
    const selector = this.selectors.get(session);
    if (!selector) return;
    const pending = selector.gate;
    selector.gate = undefined;
    if (!allowed) return;
    if (typeof pending === "function") pending();
    else selector.gate = true;
  }

  /** Count selector calls outside inference, including pre-header failures. */
  decision(requestId: string, requestedModel: string, attempt: number, profileIndex: number) {
    if (!routing.hasSubscribers) return undefined;
    const identity = { requestId, requestedModel, actualModel: "ai-decide", attempt, profileIndex };
    const start = performance.now();
    if (attempt === 1) this.decisions.recordRequest();
    this.decisions.publish({ type: "attempt.started", ...identity });
    return (status?: number, error?: unknown) => {
      this.decisions.recordAttempt(status);
      const errorCategory = classifyModelFailure(status, error);
      this.decisions.publish({
        type: "attempt.completed",
        ...identity,
        durationMs: performance.now() - start,
        status,
        errorCategory,
      });
    };
  }

  start(event: SessionHttpRequest, actualModel: string, profileIndex: number): void {
    if (!inference.hasSubscribers || event.response) return;
    const selector = event.kind === "primary" ? this.selectors.get(event.sessionID) : undefined;
    if (selector && selector.gate !== true) {
      selector.gate = () => this.dispatch(event, actualModel, profileIndex, selector.id);
      return;
    }
    if (selector) selector.gate = undefined;
    this.dispatch(event, actualModel, profileIndex, selector?.id);
  }

  private dispatch(
    event: SessionHttpRequest,
    actualModel: string,
    profileIndex: number,
    selector?: string,
  ) {
    const primary = event.kind === "primary";
    const start = performance.now();
    let step = primary ? this.primary.get(event.sessionID) : undefined;
    if (!step) {
      step = {
        requestId: randomUUID(),
        requestedModel: selector ?? actualModel,
        selectionSource: selector ? "automatic" : "explicit",
        start,
        attempt: 0,
      };
      if (primary) this.primary.set(event.sessionID, step);
      this.feed.recordRequest();
      this.feed.publish({ type: "request.started", ...this.intent(step) });
    }
    if (step.active) this.endAttempt(step.active);
    const target = { actualModel, profileIndex };
    const dispatch: Dispatch = { step, target, start, attempt: ++step.attempt };
    step.active = dispatch;
    this.pending.set(event.request, dispatch);
    const previous = primary ? this.previous.get(event.sessionID) : undefined;
    if (primary) this.previous.set(event.sessionID, target);
    const started = this.feed.publish({ type: "attempt.started", ...this.identity(dispatch) });
    if (
      started &&
      previous &&
      (previous.actualModel !== actualModel || previous.profileIndex !== profileIndex)
    ) {
      this.transitions.set(started, previous);
    }
  }

  response(event: SessionHttpResponse): void {
    const dispatch = this.pending.get(event.request);
    if (!dispatch || dispatch.done) return;
    this.pending.delete(event.request);
    const { step, target } = dispatch;
    const { status, ok } = event.response;
    this.endAttempt(dispatch, status);
    // A primary HTTP failure is not a final dispatch until OpenCode stops retrying.
    if (!ok && event.kind === "primary") return;
    if (event.kind === "primary" && this.primary.get(event.sessionID) === step) {
      this.primary.delete(event.sessionID);
    }
    this.complete(dispatch, status);
    const identity = { ...this.intent(step), actualModel: target.actualModel };
    event.response = observeModelUsage(
      event.response,
      "openai-responses",
      event.request.signal,
      (report) => {
        this.finish(dispatch, status, report);
      },
      undefined,
      (report) =>
        this.feed.publish({ ...report, ...identity, durationMs: performance.now() - step.start }),
    );
  }

  /** Execution completion, interruption or deletion closes even a pre-header failure. */
  clear(session: string, aborted = false): void {
    this.selectors.delete(session);
    this.previous.delete(session);
    const dispatch = this.primary.get(session)?.active;
    this.primary.delete(session);
    if (!dispatch) return;
    this.endAttempt(dispatch, undefined, aborted);
    const status = aborted ? 499 : (dispatch.status ?? 502);
    this.complete(dispatch, status);
    this.finish(dispatch, status, {
      usage: {},
      state: "unavailable",
      source: "upstream",
      reason: aborted ? "aborted" : "body-error",
    });
  }

  close(): void {
    this.primary.clear();
    this.selectors.clear();
    this.previous.clear();
    this.feed.close();
    this.decisions.close();
  }

  private intent({ requestId, requestedModel, selectionSource }: Step) {
    return { requestId, requestedModel, selectionSource };
  }
  private identity({ step, target, attempt }: Dispatch) {
    return { requestId: step.requestId, requestedModel: step.requestedModel, ...target, attempt };
  }
  private endAttempt(dispatch: Dispatch, status?: number, aborted = false) {
    if (dispatch.done) return;
    dispatch.done = true;
    dispatch.status = status;
    this.feed.recordAttempt(status);
    const errorCategory =
      status === undefined ? (aborted ? "cancelled" : "transport") : classifyModelFailure(status);
    this.feed.publish({
      type: "attempt.completed",
      ...this.identity(dispatch),
      durationMs: performance.now() - dispatch.start,
      status,
      errorCategory,
      failureStage: errorCategory ? "upstream-headers" : undefined,
    });
  }
  private complete({ step, target }: Dispatch, status: number) {
    this.feed.publish({
      type: "request.completed",
      ...this.intent(step),
      actualModel: target.actualModel,
      durationMs: performance.now() - step.start,
      status,
      outcome: status === 499 ? "aborted" : status >= 400 ? "error" : "success",
    });
  }
  private finish(
    { step, target, status: upstream }: Dispatch,
    status: number,
    report: ModelUsageReport,
  ) {
    const identity = { ...this.intent(step), actualModel: target.actualModel };
    this.feed.publish({ type: "request.usage", ...identity, ...report });
    const aborted = report.reason === "aborted";
    const failed =
      status >= 400 || report.reason === "body-error" || report.reason === "incomplete-stream";
    this.feed.publish({
      type: "request.terminal",
      ...identity,
      durationMs: performance.now() - step.start,
      status,
      outcome: aborted ? "aborted" : failed ? "error" : "completed",
      errorCategory: aborted
        ? "cancelled"
        : failed
          ? !upstream
            ? "transport"
            : (classifyModelFailure(status) ?? "generation")
          : undefined,
      failureStage:
        failed || aborted
          ? upstream && upstream < 400
            ? "upstream-body"
            : "upstream-headers"
          : undefined,
    });
  }
}
