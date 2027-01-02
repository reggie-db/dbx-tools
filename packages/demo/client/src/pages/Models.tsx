import { Button } from "@databricks/appkit-ui/react";
import { useAuthGateStatus } from "@dbx-tools/ui/react";
import {
  ChatComposer,
  ChatView,
  formatChatMetricValue,
  isActiveChatStatus,
  ModelSelector,
  selectedModelTurnMetrics,
  SuggestionPills,
  type ChatModelOption,
  type ChatStatus,
  useMastraChat,
} from "@dbx-tools/ui-mastra/react";
import { useMastraClient, useMastraModels } from "@dbx-tools/ui-mastra/support";
import { PlusIcon, RouteIcon, SparklesIcon, Trash2Icon, XIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  orderPanes,
  PANES_STORAGE_KEY,
  readStoredPanes,
  storePanes,
  type PaneDescriptor,
} from "./model-panes.ts";

/** Default AI Decide model; the picker offers every `ai-decide-<tier>` id the gateway lists. */
const AI_DECIDE_DEFAULT_MODEL = "ai-decide-auto";
const GENIE_VALUE = "__genie__";
const GENIE_OPTION: ChatModelOption = {
  name: GENIE_VALUE,
  displayName: "Genie only",
  family: "genie",
};
const COMPOSER_ICON_ACTION_CLASS =
  "size-7 shrink-0 rounded-full border border-input bg-background p-0 shadow-xs hover:bg-accent hover:text-accent-foreground";
const FALLBACK_SUGGESTIONS = [
  "Explain idempotency in API retries in two concise sentences.",
  "Compare optimistic and pessimistic locking, including when you would choose each.",
  "Design a zero-downtime plan to extract authentication from a TypeScript monolith, including rollout, rollback, observability, and data migration.",
] as const;
function createPane(descriptor: Omit<PaneDescriptor, "id" | "threadId">): PaneDescriptor {
  return { ...descriptor, id: crypto.randomUUID(), threadId: crypto.randomUUID() };
}

type PaneController = {
  send: (text: string) => void;
  clear: () => Promise<void>;
};

function defaultPanes(
  models: readonly ChatModelOption[],
  genieAvailable: boolean,
  rankedModels: { gpt?: ChatModelOption; claude?: ChatModelOption },
): PaneDescriptor[] {
  const panes: PaneDescriptor[] = [];
  if (models.some((model) => model.name === AI_DECIDE_DEFAULT_MODEL)) {
    panes.push(
      createPane({
        kind: "mastra",
        title: "AI Decide",
        initialModel: AI_DECIDE_DEFAULT_MODEL,
      }),
    );
  }
  if (rankedModels.gpt) {
    panes.push(
      createPane({
        kind: "mastra",
        title: "OpenAI",
        initialModel: rankedModels.gpt.name,
      }),
    );
  }
  if (rankedModels.claude) {
    panes.push(
      createPane({
        kind: "mastra",
        title: "Anthropic",
        initialModel: rankedModels.claude.name,
      }),
    );
  }
  if (genieAvailable) {
    panes.push(createPane({ kind: "genie", title: "Genie only" }));
  }
  return panes;
}

const Models = () => {
  const [suggestions, setSuggestions] = useState<string[]>([...FALLBACK_SUGGESTIONS]);
  const [panes, setPanes] = useState<PaneDescriptor[]>([]);
  const [panesInitialized, setPanesInitialized] = useState(false);
  const { storageKey, loading: identityLoading, ungated: genieAvailable } = useAuthGateStatus();
  const panesKey = storageKey(PANES_STORAGE_KEY);
  const [rankedModels, setRankedModels] = useState<{
    gpt?: ChatModelOption;
    claude?: ChatModelOption;
  }>();
  const [statuses, setStatuses] = useState<Record<string, ChatStatus>>({});
  const [clearArmed, setClearArmed] = useState(false);
  const [clearFailed, setClearFailed] = useState(false);
  const controllers = useRef(new Map<string, PaneController>());
  const recentPrompts = useRef<string[]>([]);
  const restoredContextTimer = useRef<number | undefined>(undefined);
  const regenerateAfterResponse = useRef(false);
  const defaultsInitialized = useRef(false);
  const mastraClient = useMastraClient();
  const { models, loading: modelsLoading, error: modelsError } = useMastraModels();

  const generateSuggestions = useCallback(() => {
    const recent = new Set(recentPrompts.current.map((value) => value.trim().toLowerCase()));
    const available = FALLBACK_SUGGESTIONS.filter(
      (suggestion) => !recent.has(suggestion.trim().toLowerCase()),
    );
    setSuggestions([...(available.length > 0 ? available : FALLBACK_SUGGESTIONS)]);
  }, []);

  useEffect(() => {
    return () => {
      if (restoredContextTimer.current !== undefined) {
        window.clearTimeout(restoredContextTimer.current);
      }
    };
  }, [generateSuggestions]);

  useEffect(() => {
    const controller = new AbortController();
    void Promise.all([
      mastraClient.resolveModel("gpt", controller.signal),
      mastraClient.resolveModel("claude", controller.signal),
    ])
      .then(([gpt, claude]) => {
        if (!controller.signal.aborted) setRankedModels({ gpt, claude });
      })
      .catch(() => {
        if (!controller.signal.aborted) setRankedModels({});
      });
    return () => controller.abort();
  }, [mastraClient]);

  useEffect(() => {
    if (
      defaultsInitialized.current ||
      modelsLoading ||
      identityLoading ||
      rankedModels === undefined
    ) {
      return;
    }
    const modelNames = new Set(models.map(({ name }) => name));
    let cancelled = false;
    void readStoredPanes(panesKey).then((storedPanes) => {
      if (cancelled) return;
      defaultsInitialized.current = true;
      const stored = storedPanes?.filter((pane) =>
        pane.kind === "genie"
          ? genieAvailable
          : Boolean(pane.initialModel && modelNames.has(pane.initialModel)),
      );
      setPanes(orderPanes(stored ?? defaultPanes(models, genieAvailable, rankedModels), models));
      setPanesInitialized(true);
    });
    return () => {
      cancelled = true;
    };
  }, [genieAvailable, identityLoading, models, modelsLoading, panesKey, rankedModels]);
  useEffect(() => {
    // Without the model list every saved model pane was filtered out; keep the saved copy.
    if (panesInitialized && panesKey && !modelsError) void storePanes(panesKey, panes);
  }, [modelsError, panes, panesInitialized, panesKey]);

  const registerPane = useCallback((id: string, controller?: PaneController) => {
    if (controller) controllers.current.set(id, controller);
    else controllers.current.delete(id);
  }, []);
  const reportStatus = useCallback((id: string, status?: ChatStatus) => {
    setStatuses((current) => {
      if (status === undefined) {
        if (!(id in current)) return current;
        const next = { ...current };
        delete next[id];
        return next;
      }
      if (current[id] === status) return current;
      return { ...current, [id]: status };
    });
  }, []);
  const running = panes.some((pane) => {
    const status = statuses[pane.id];
    return status ? isActiveChatStatus(status) : false;
  });
  useEffect(() => {
    if (running) {
      regenerateAfterResponse.current = true;
      return;
    }
    if (!regenerateAfterResponse.current) return;
    regenerateAfterResponse.current = false;
    generateSuggestions();
  }, [generateSuggestions, running]);
  const submit = (prompt: string) => {
    const text = prompt.trim();
    if (!text || panes.length === 0) return;
    setClearArmed(false);
    recentPrompts.current = [...recentPrompts.current, text].slice(-8);
    regenerateAfterResponse.current = true;
    setSuggestions([]);
    for (const pane of panes) controllers.current.get(pane.id)?.send(text);
  };
  const paneOptions = useMemo(
    () => (genieAvailable ? [GENIE_OPTION, ...models] : models),
    [genieAvailable, models],
  );
  const addPane = (value: string) => {
    if (value === GENIE_VALUE) {
      setPanes((current) => [...current, createPane({ kind: "genie", title: "Genie only" })]);
      return;
    }
    const initialModel = value;
    const model = models.find((candidate) => candidate.name === initialModel);
    const pane = createPane({
      kind: "mastra",
      title: model?.displayName ?? model?.name ?? "Mastra default",
      initialModel,
    });
    setPanes((current) => orderPanes([...current, pane], models));
  };
  // Genie names the conversation on its first turn; the transcript is stored under that id.
  const updatePaneThread = (id: string, threadId: string) => {
    setPanes((current) => current.map((pane) => (pane.id === id ? { ...pane, threadId } : pane)));
  };
  const closePane = (id: string) => {
    controllers.current.delete(id);
    setPanes((current) => current.filter((pane) => pane.id !== id));
    reportStatus(id, undefined);
  };
  const clearAll = () => {
    if (!clearArmed) {
      setClearArmed(true);
      return;
    }
    setClearArmed(false);
    recentPrompts.current = [];
    regenerateAfterResponse.current = false;
    setSuggestions([...FALLBACK_SUGGESTIONS]);
    setClearFailed(false);
    void Promise.allSettled([...controllers.current.values()].map(({ clear }) => clear())).then(
      (results) => setClearFailed(results.some((result) => result.status === "rejected")),
    );
  };
  const refreshRestoredSuggestions = useCallback(() => {
    if (restoredContextTimer.current !== undefined) {
      window.clearTimeout(restoredContextTimer.current);
    }
    restoredContextTimer.current = window.setTimeout(() => {
      restoredContextTimer.current = undefined;
      generateSuggestions();
    }, 100);
  }, [generateSuggestions]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-hidden p-2 md:p-4">
      {clearFailed && (
        <p role="alert" className="text-sm text-destructive">
          Some chats could not be cleared. Try again.
        </p>
      )}
      {panes.length > 0 ? (
        <div className="flex min-h-0 flex-1 snap-x snap-proximity scroll-px-2 gap-2 overflow-x-auto overscroll-x-contain pb-1 touch-pan-x [-webkit-overflow-scrolling:touch] md:scroll-px-3 md:gap-3">
          {panes.map((pane) => (
            <ModelChatPane
              key={pane.id}
              pane={pane}
              onClose={() => closePane(pane.id)}
              onRegister={registerPane}
              onStatusChange={reportStatus}
              onContextRestored={refreshRestoredSuggestions}
              onThreadIdChange={updatePaneThread}
            />
          ))}
        </div>
      ) : panesInitialized ? (
        <div className="flex min-h-0 flex-1 items-center justify-center rounded-xl border border-dashed border-border text-sm text-muted-foreground">
          Add a model or Genie chat to start comparing.
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 items-center justify-center text-sm text-muted-foreground">
          Loading available models...
        </div>
      )}

      <div className="group/composer shrink-0 border-t border-border/70 bg-background">
        <div className="mx-auto min-h-0 w-full max-w-4xl px-3 pt-2 group-focus-within/composer:hidden md:px-6">
          <SuggestionPills
            questions={suggestions}
            onSelect={submit}
            className="h-7 flex-nowrap overflow-x-auto md:flex-nowrap md:overflow-x-auto [&>button]:h-7 [&>button]:min-w-0 [&>button]:max-w-64 [&>button]:justify-start [&>button]:truncate [&>button]:border-border/70 [&>button]:bg-muted/30 [&>button]:px-2.5 [&>button]:py-0 [&>button]:text-[11px] [&>button]:leading-none"
          />
        </div>
        <ChatComposer
          focusRequest={0}
          status="ready"
          sendMessage={(message) => submit(message.text ?? "")}
          queuedSteers={[]}
          onSendSteerNow={undefined}
          onRemoveSteer={undefined}
          onReorderSteers={undefined}
          onStop={undefined}
          models={undefined}
          model={undefined}
          onModelChange={undefined}
          defaultModelName={undefined}
          defaultModelId={undefined}
          defaultModelLoading={false}
          workspaceLabel={undefined}
          reasoningEffort={undefined}
          onReasoningEffortChange={undefined}
          composerActions={undefined}
          modelSelectorActions={undefined}
          composerLeadingActions={
            <>
              <ModelSelector
                models={paneOptions}
                onModelChange={addPane}
                showDefault={false}
                align="start"
                trigger={
                  <Button
                    type="button"
                    variant="outline"
                    size="icon"
                    className={`${COMPOSER_ICON_ACTION_CLASS} [&_svg]:size-3`}
                    aria-label="Add model comparison"
                    title="Add model comparison"
                  >
                    <PlusIcon aria-hidden />
                  </Button>
                }
              />
              <Button
                type="button"
                variant={clearArmed ? "destructive" : "outline"}
                size="icon"
                className={`${COMPOSER_ICON_ACTION_CLASS} [&_svg]:size-3 ${
                  clearArmed
                    ? "border-destructive bg-destructive text-white hover:bg-destructive/90"
                    : ""
                }`}
                aria-label={clearArmed ? "Confirm clear all chats" : "Clear all chats"}
                title={clearArmed ? "Click again to clear all chats" : "Clear all chats"}
                disabled={running || panes.length === 0}
                onClick={clearAll}
              >
                <Trash2Icon />
              </Button>
            </>
          }
          allowAttachments={false}
          isLoadingHistory={false}
          onClear={undefined}
          onExportConversation={undefined}
          onResumeFollow={() => undefined}
        />
      </div>
    </div>
  );
};

const ModelChatPane = ({
  pane,
  onClose,
  onRegister,
  onStatusChange,
  onContextRestored,
  onThreadIdChange,
}: {
  pane: PaneDescriptor;
  onClose: () => void;
  onRegister: (id: string, controller?: PaneController) => void;
  onStatusChange: (id: string, status?: ChatStatus) => void;
  onContextRestored: () => void;
  onThreadIdChange: (id: string, threadId: string) => void;
}) => {
  const chat = useMastraChat({
    ...(pane.kind === "genie"
      ? { genieSpace: "default" }
      : {
          agentId: "models",
          model: pane.initialModel,
        }),
    conversationHistory: "browser",
    showSelectedModel: true,
    metrics: ["time", "usd"],
    enableClear: true,
    enableRetry: false,
    enableFeedback: false,
    browserPersistence: true,
    queueMessages: false,
    suggestions: [],
    followUpSuggestions: "none",
    threadId: pane.threadId,
    onThreadIdChange: (threadId) => onThreadIdChange(pane.id, threadId),
    threadPlacement: "disabled",
    requestContext: { route: "/models", surface: pane.title },
  });
  const totalMetrics = conversationTotalMetrics(chat.messages);
  const restoredContextReported = useRef(false);

  useEffect(() => {
    if (!chat.browserPersistenceHydrated) return;
    if (!restoredContextReported.current && chat.messages.length > 0) {
      restoredContextReported.current = true;
      onContextRestored();
    }
  }, [chat.browserPersistenceHydrated, chat.messages, onContextRestored]);

  useEffect(() => {
    onStatusChange(pane.id, chat.status);
  }, [chat.status, onStatusChange, pane.id]);
  useEffect(() => {
    onRegister(pane.id, {
      send: (text) => chat.sendMessage({ text }),
      clear: async () => {
        await chat.onClear?.();
      },
    });
    return () => {
      onRegister(pane.id, undefined);
      onStatusChange(pane.id, undefined);
    };
  }, [chat.onClear, chat.sendMessage, onRegister, onStatusChange, pane.id]);

  return (
    <section className="flex min-h-0 w-[calc(100dvw-3rem)] min-w-[calc(100dvw-3rem)] shrink-0 snap-start snap-always flex-col overflow-hidden border border-border bg-background sm:w-full sm:min-w-[20rem] sm:flex-1 sm:basis-0 xl:min-w-[20rem]">
      <header className="shrink-0 border-b border-border/70 px-3 py-2">
        <div className="flex min-w-0 items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            {pane.kind === "genie" ? (
              <SparklesIcon className="size-4 shrink-0 text-[#FF3621]" aria-hidden />
            ) : (
              <RouteIcon className="size-4 shrink-0 text-primary" aria-hidden />
            )}
            <h2 className="truncate text-sm font-semibold">{pane.title}</h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 shrink-0 rounded-full"
            aria-label={`Close ${pane.title} chat`}
            title="Close chat"
            onClick={onClose}
          >
            <XIcon className="size-3.5" />
          </Button>
        </div>
        <div
          className="mt-1.5 grid grid-cols-4 divide-x divide-border/60 rounded-md bg-muted/35 py-1 text-xs"
          aria-label="Conversation totals"
        >
          <Metric
            label="Tokens"
            value={formatChatMetricValue("tokens", totalMetrics.tokens, {
              compactTokens: false,
            })}
          />
          <Metric
            label="Time"
            value={formatChatMetricValue("time", totalMetrics.timeMs, {
              spacedDuration: true,
            })}
          />
          <Metric
            label="DBU"
            value={formatChatMetricValue("dbu", totalMetrics.dbu, { includeUnit: false })}
          />
          <Metric label="USD" value={formatChatMetricValue("usd", totalMetrics.usd)} />
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <ChatView
          {...chat}
          models={undefined}
          onModelChange={undefined}
          suggestions={[]}
          followUpSuggestions="none"
          showComposer={false}
          showThreadBarActions={false}
          className="min-h-0 flex-1"
        />
      </div>
    </section>
  );
};

type ConversationTotalMetrics = {
  tokens?: number;
  timeMs?: number;
  dbu?: number;
  usd?: number;
};

function conversationTotalMetrics(
  messages: ReturnType<typeof useMastraChat>["messages"],
): ConversationTotalMetrics {
  const totals = { tokens: 0, timeMs: 0, dbu: 0, usd: 0 };
  const available = { tokens: false, timeMs: false, dbu: false, usd: false };
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    const metrics = selectedModelTurnMetrics(message);
    if (!metrics) continue;
    for (const metric of ["tokens", "timeMs", "dbu", "usd"] as const) {
      const value = metrics[metric];
      if (value === undefined) continue;
      totals[metric] += value;
      available[metric] = true;
    }
  }
  return {
    ...(available.tokens ? { tokens: totals.tokens } : {}),
    ...(available.timeMs ? { timeMs: totals.timeMs } : {}),
    ...(available.dbu ? { dbu: totals.dbu } : {}),
    ...(available.usd ? { usd: totals.usd } : {}),
  };
}

const Metric = ({ label, value }: { label: string; value: string }) => (
  <div className="min-w-0 px-1.5 py-0.5">
    <div className="truncate text-[10px] leading-3 text-muted-foreground">{label}</div>
    <div
      className="truncate text-[11px] font-medium leading-4 text-foreground tabular-nums"
      title={value}
    >
      {value}
    </div>
  </div>
);

export default Models;
