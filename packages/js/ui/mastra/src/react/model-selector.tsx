import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Slider,
  Spinner,
} from "@databricks/appkit-ui/react";
import { toLabel } from "@dbx-tools/shared-core";
import type { ReasoningEffort } from "@dbx-tools/shared-model";
import { CheckIcon, ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { useMemo, useState, type ReactElement, type ReactNode } from "react";
import type { ChatModelOption, ChatViewProps } from "./types.ts";

const OTHER_FAMILY = "other";

/** Props for {@link ModelSelector}. */
export interface ModelSelectorProps {
  /** Models to offer, grouped by `family` in order of first appearance. */
  models: readonly ChatModelOption[];
  /** Selected model name. Empty or omitted means the server default. */
  model?: string;
  /** Display name of the server default. */
  defaultModelName?: string;
  /** Endpoint id behind the server default, used for its reasoning efforts. */
  defaultModelId?: string;
  /** Show a spinner while the server default is still being resolved. */
  defaultModelLoading?: boolean;
  /** Offer the server default as the first choice. Defaults to true. */
  showDefault?: boolean;
  /** Selected reasoning effort. Undefined means the provider default. */
  reasoningEffort?: ChatViewProps["reasoningEffort"];
  /** Called with a new reasoning effort. Omit to hide the reasoning control. */
  onReasoningEffortChange?: ChatViewProps["onReasoningEffortChange"];
  /** Called with the chosen model name, or an empty string for the server default. */
  onModelChange: NonNullable<ChatViewProps["onModelChange"]>;
  /** Extra controls shown below the model list. */
  actions?: ReactNode;
  /** Workspace name shown below the model list. */
  workspaceLabel?: ChatViewProps["workspaceLabel"];
  /** Button that opens the menu. Defaults to one labeled with the selected model. */
  trigger?: ReactElement;
  /** Menu alignment against the trigger. Defaults to `"end"`. */
  align?: "start" | "center" | "end";
}

/** Convert a normalized family token into a compact menu label. */
function familyLabel(family: string): string {
  return family.length <= 3 ? family.toUpperCase() : toLabel(family);
}

/** Resolve the label shown for a model endpoint. */
function modelLabel(model: ChatModelOption): string {
  return model.displayName || model.name;
}

/** Reasoning selector backed only by efforts published for the active model. */
const ReasoningControl = ({
  efforts,
  value,
  onChange,
}: {
  efforts: readonly ReasoningEffort[];
  value: ChatViewProps["reasoningEffort"];
  onChange: NonNullable<ChatViewProps["onReasoningEffortChange"]>;
}) => {
  const selectedIndex = value === undefined ? 0 : Math.max(0, efforts.indexOf(value) + 1);
  const selectedLabel = value === undefined ? "Auto" : toLabel(value);

  return (
    <div className="space-y-2 px-2 py-1.5">
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="font-medium text-foreground">Reasoning</span>
        <span className="text-muted-foreground">{selectedLabel}</span>
      </div>
      <Slider
        aria-label="Reasoning effort"
        min={0}
        max={efforts.length}
        step={1}
        value={[selectedIndex]}
        onValueChange={([index = 0]) => onChange(index === 0 ? undefined : efforts[index - 1])}
      />
    </div>
  );
};

/** Family menu that shows one scoped endpoint list at a time. */
const FamilyPicker = ({
  families,
  selectedModelId,
  model,
  defaultModelName,
  showDefault,
  showLoading,
  activeFamily,
  onActiveFamilyChange,
  onModelChange,
}: {
  families: Array<[string, ChatModelOption[]]>;
  selectedModelId?: string;
  model?: string;
  defaultModelName?: string;
  showDefault: boolean;
  showLoading: boolean;
  activeFamily?: string;
  onActiveFamilyChange: (family: string | undefined) => void;
  onModelChange: NonNullable<ChatViewProps["onModelChange"]>;
}) => {
  if (activeFamily) {
    const options = families.find(([family]) => family === activeFamily)?.[1] ?? [];
    const choices = options.filter((option) => option.name !== selectedModelId);
    return (
      <>
        <DropdownMenuItem
          className="gap-2 text-xs font-medium"
          onSelect={(event) => {
            event.preventDefault();
            onActiveFamilyChange(undefined);
          }}
        >
          <ChevronLeftIcon className="size-3" />
          Models
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup onValueChange={onModelChange}>
          {choices.map((option) => (
            <DropdownMenuRadioItem key={option.name} value={option.name} className="text-xs">
              {modelLabel(option)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </>
    );
  }

  return (
    <>
      <DropdownMenuLabel className="text-xs">Models</DropdownMenuLabel>
      {showDefault && (
        <>
          <DropdownMenuItem className="gap-2 text-xs" onSelect={() => onModelChange("")}>
            {showLoading ? (
              <>
                <Spinner className="size-3 shrink-0" />
                <span className="sr-only">Loading default model</span>
              </>
            ) : (
              <span>{defaultModelName ? `Default (${defaultModelName})` : "Default"}</span>
            )}
            {!model && !showLoading && <CheckIcon className="ml-auto size-3" />}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
        </>
      )}
      {families.map(([family, options]) => {
        if (options.length === 1) {
          const [option] = options;
          if (!option) return null;
          return (
            <DropdownMenuItem
              key={family}
              className="gap-2 text-xs"
              onSelect={() => onModelChange(option.name)}
            >
              <span>{modelLabel(option)}</span>
              {option.name === selectedModelId && <CheckIcon className="ml-auto size-3" />}
            </DropdownMenuItem>
          );
        }
        const choices = options.filter((option) => option.name !== selectedModelId);
        if (choices.length === 0) return null;
        return (
          <DropdownMenuItem
            key={family}
            className="gap-2 text-xs"
            onSelect={(event) => {
              event.preventDefault();
              onActiveFamilyChange(family);
            }}
          >
            <span>{familyLabel(family)}</span>
            <span className="ml-auto tabular-nums text-muted-foreground">{options.length}</span>
            <ChevronRightIcon className="size-3 text-muted-foreground" />
          </DropdownMenuItem>
        );
      })}
    </>
  );
};

/**
 * Family-first model picker with one menu for models and controls.
 */
export const ModelSelector = ({
  models,
  model,
  defaultModelName,
  defaultModelId,
  defaultModelLoading = false,
  showDefault = true,
  reasoningEffort,
  onReasoningEffortChange,
  onModelChange,
  actions,
  workspaceLabel,
  trigger,
  align = "end",
}: ModelSelectorProps) => {
  const [open, setOpen] = useState(false);
  const [activeFamily, setActiveFamily] = useState<string>();
  const selectedModelId = model || defaultModelId;
  const selectedModel = models.find((option) => option.name === selectedModelId);
  const reasoningEfforts = selectedModel?.reasoningEfforts ?? [];
  const showLoading = defaultModelLoading && !model;
  const triggerLabel = model
    ? modelLabel(models.find((option) => option.name === model) ?? { name: model })
    : defaultModelName || "Default";
  const families = useMemo(() => {
    const grouped = new Map<string, ChatModelOption[]>();
    for (const option of models) {
      const family = option.family || OTHER_FAMILY;
      const current = grouped.get(family);
      if (current) current.push(option);
      else grouped.set(family, [option]);
    }
    return [...grouped.entries()].sort(([left], [right]) => {
      if (left === OTHER_FAMILY) return 1;
      if (right === OTHER_FAMILY) return -1;
      return 0;
    });
  }, [models]);

  return (
    <DropdownMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) setActiveFamily(undefined);
      }}
    >
      <DropdownMenuTrigger asChild>
        {trigger ?? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 max-w-[190px] gap-1.5 px-2 text-xs font-normal"
            aria-label={showLoading ? "Loading default model" : `Model: ${triggerLabel}`}
          >
            {showLoading ? (
              <>
                <Spinner className="size-3 shrink-0" />
                <span className="sr-only">Loading default model</span>
              </>
            ) : (
              <>
                <span className="truncate">{triggerLabel}</span>
                <ChevronDownIcon className="size-3 shrink-0 text-muted-foreground" />
              </>
            )}
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align={align}
        collisionPadding={8}
        className="max-h-[min(32rem,calc(100dvh-1rem))] w-48 max-w-[calc(100vw_-_1rem)] overflow-y-auto"
      >
        <FamilyPicker
          families={families}
          selectedModelId={selectedModelId}
          model={model}
          defaultModelName={defaultModelName}
          showDefault={showDefault}
          showLoading={showLoading}
          activeFamily={activeFamily}
          onActiveFamilyChange={setActiveFamily}
          onModelChange={onModelChange}
        />
        {!activeFamily ? (
          <>
            {workspaceLabel && (
              <>
                <DropdownMenuSeparator />
                <div className="px-2 py-1.5 text-xs break-words text-muted-foreground">
                  {workspaceLabel}
                </div>
              </>
            )}
            {(actions || (reasoningEfforts.length > 0 && onReasoningEffortChange)) && (
              <DropdownMenuSeparator />
            )}
            {actions && <div className="px-1">{actions}</div>}
            {reasoningEfforts.length > 0 && onReasoningEffortChange && (
              <ReasoningControl
                efforts={reasoningEfforts}
                value={reasoningEffort}
                onChange={onReasoningEffortChange}
              />
            )}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
