import { Progress, cn } from "@databricks/appkit-ui/react";
import type { ModelRoutePartData } from "@dbx-tools/shared-mastra";
import { type AiDecideObservation, toModelDisplayName } from "@dbx-tools/shared-model";

const MAX_MODELS = 5;

const SOURCE_LABELS = {
  router: "New decision",
  affinity: "Kept from an earlier decision",
  replan: "Decided again after a model failed",
  upgrade: "Upgrade requested",
  fallback: "AI Decide unavailable, default model used",
} as const satisfies Record<NonNullable<AiDecideObservation["source"]>, string>;

const UNCERTAINTY_LABELS = {
  "narrow-margin": "Close call, took the stronger model",
  "low-confidence": "Low confidence, took the stronger model",
  "narrow-margin-and-low-confidence": "Close call and low confidence, took the stronger model",
} as const satisfies Record<NonNullable<AiDecideObservation["uncertaintyReason"]>, string>;

const percent = (value: number): string => `${Math.round(value * 100)}%`;

/** Most likely models first, always including the one that was selected. */
function rankedModels(
  probabilities: AiDecideObservation["probabilities"],
  selected: string,
): [model: string, probability: number][] {
  const ranked = Object.entries(probabilities ?? {}).sort(([, left], [, right]) => right - left);
  const top = ranked.slice(0, MAX_MODELS);
  const chosen = ranked.find(([model]) => model === selected);
  return chosen && !top.includes(chosen) ? [...top.slice(0, -1), chosen] : top;
}

function decidedBy({ decisionModel, routerMs, source }: AiDecideObservation): string | undefined {
  if (!decisionModel) return undefined;
  const name = toModelDisplayName(decisionModel);
  return source !== "affinity" && routerMs > 0 ? `${name} in ${Math.round(routerMs)} ms` : name;
}

/** How AI Decide reached a selection, with its explanation when it gave one. */
export const AiDecideFacts = ({ decision }: { decision: AiDecideObservation }) => {
  const facts: [label: string, value: string | undefined][] = [
    ["How", decision.source && SOURCE_LABELS[decision.source]],
    ["Tier", decision.tier],
    ["Confidence", decision.confidence === undefined ? undefined : percent(decision.confidence)],
    ["Effort", decision.reasoningEffort],
    ["Uncertainty", decision.uncertaintyReason && UNCERTAINTY_LABELS[decision.uncertaintyReason]],
    ["Decided by", decidedBy(decision)],
  ];
  return (
    <div className="grid max-w-md gap-1 text-xs">
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5">
        {facts.map(([label, value]) =>
          value ? (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="tabular-nums">{value}</dd>
            </div>
          ) : null,
        )}
      </dl>
      {decision.explanation ? (
        <p className="text-muted-foreground">{decision.explanation}</p>
      ) : null}
    </div>
  );
};

/** Model probabilities and decision facts for one routed selection. */
export const AiDecideDetails = ({
  decision,
  model,
}: {
  decision: AiDecideObservation;
  model: ModelRoutePartData["model"];
}) => {
  const models = rankedModels(decision.probabilities, model);
  return (
    <div data-slot="ai-decide-details" className="grid gap-2 py-1 text-xs">
      {models.length > 0 ? (
        <ul aria-label="Model probabilities" className="grid max-w-md gap-1">
          {models.map(([name, probability]) => {
            const selected = name === model;
            const label = toModelDisplayName(name);
            return (
              <li
                key={name}
                aria-current={selected || undefined}
                title={name}
                className={cn(
                  "grid grid-cols-[minmax(0,1fr)_minmax(3rem,6rem)_2.5rem] items-center gap-2",
                  selected ? "font-medium text-foreground" : "text-muted-foreground",
                )}
              >
                <span className="truncate">{label}</span>
                <Progress
                  aria-label={label}
                  value={probability * 100}
                  className={cn(
                    "h-1.5 bg-muted",
                    !selected && "[&>[data-slot=progress-indicator]]:bg-muted-foreground/40",
                  )}
                />
                <span className="text-right tabular-nums">{percent(probability)}</span>
              </li>
            );
          })}
        </ul>
      ) : null}
      <AiDecideFacts decision={decision} />
    </div>
  );
};
