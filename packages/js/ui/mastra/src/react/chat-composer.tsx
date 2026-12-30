import {
  Badge,
  Button,
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
  Spinner,
  cn,
} from "@databricks/appkit-ui/react";
import { errorMessage, log, toError } from "@dbx-tools/shared-core";
import { ConfirmDialog, IconTooltipButton } from "@dbx-tools/ui/react";
import type { FileUIPart } from "ai";
import {
  GripVerticalIcon,
  ImagePlusIcon,
  SendHorizontalIcon,
  SendIcon,
  SquareIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useCallback, useId, useLayoutEffect, useRef, useState } from "react";
import { autosizeComposerTextarea, observeComposerWidth } from "./_composer-autosize.ts";
import { imageFileToUIPart, MAX_COMPOSER_IMAGES } from "./_image-attachments.ts";
import { ModelSelector } from "./_model-selector.tsx";
import { ExportMenu } from "./export-menu.tsx";
import { isActiveChatStatus, type ChatViewProps } from "./types.ts";

type QueuedSteerListProps = {
  queuedSteers: NonNullable<ChatViewProps["queuedSteers"]>;
  onSendSteerNow: ChatViewProps["onSendSteerNow"];
  onRemoveSteer: ChatViewProps["onRemoveSteer"];
  onReorderSteers: ChatViewProps["onReorderSteers"];
};

const QueuedSteerList = ({
  queuedSteers,
  onSendSteerNow,
  onRemoveSteer,
  onReorderSteers,
}: QueuedSteerListProps) => {
  const [draggingSteerId, setDraggingSteerId] = useState<string | null>(null);
  const steerChipRefs = useRef(new Map<string, HTMLDivElement>());
  const draggingIdRef = useRef<string | null>(null);
  const queuedSteersRef = useRef(queuedSteers);
  queuedSteersRef.current = queuedSteers;

  const reorderSteersByPointer = useCallback(
    (draggingId: string, pointerY: number) => {
      if (!onReorderSteers) return;
      const order = queuedSteersRef.current.map((steer) => steer.id);
      const rest = order.filter((id) => id !== draggingId);
      let insertAt = rest.length;
      for (let index = 0; index < rest.length; index += 1) {
        const id = rest[index];
        const chip = id === undefined ? undefined : steerChipRefs.current.get(id);
        if (!chip) continue;
        const bounds = chip.getBoundingClientRect();
        if (pointerY < bounds.top + bounds.height / 2) {
          insertAt = index;
          break;
        }
      }
      const next = [...rest];
      next.splice(insertAt, 0, draggingId);
      if (next.length === order.length && next.every((id, index) => id === order[index])) return;
      onReorderSteers(next);
    },
    [onReorderSteers],
  );

  if (queuedSteers.length === 0) return null;

  return (
    <div className="mb-2 flex flex-col gap-1">
      {queuedSteers.map((steer) => {
        const reorderable = Boolean(onReorderSteers);
        return (
          <div
            key={steer.id}
            ref={(element) => {
              if (element) steerChipRefs.current.set(steer.id, element);
              else steerChipRefs.current.delete(steer.id);
            }}
            className={cn(
              "flex items-center gap-1.5 rounded-lg border border-border/70 bg-muted/40 px-2 py-1 text-xs",
              draggingSteerId === steer.id && "opacity-50",
            )}
          >
            {reorderable && (
              <span
                role="button"
                tabIndex={-1}
                aria-label="Drag to reorder"
                className="-m-1 shrink-0 cursor-grab touch-none p-1 text-muted-foreground active:cursor-grabbing"
                onPointerDown={(event) => {
                  event.preventDefault();
                  event.currentTarget.setPointerCapture(event.pointerId);
                  draggingIdRef.current = steer.id;
                  setDraggingSteerId(steer.id);
                }}
                onPointerMove={(event) => {
                  if (draggingIdRef.current !== steer.id) return;
                  reorderSteersByPointer(steer.id, event.clientY);
                }}
                onPointerUp={(event) => {
                  event.currentTarget.releasePointerCapture(event.pointerId);
                  draggingIdRef.current = null;
                  setDraggingSteerId(null);
                }}
                onPointerCancel={() => {
                  draggingIdRef.current = null;
                  setDraggingSteerId(null);
                }}
              >
                <GripVerticalIcon className="size-3" aria-hidden="true" />
              </span>
            )}
            <span className="text-muted-foreground">Queued</span>
            <span className="min-w-0 flex-1 truncate">
              {steer.text || steer.files?.map((file) => file.filename || "Image").join(", ")}
            </span>
            {onSendSteerNow && (
              <IconTooltipButton
                tooltip="Send now - interrupts"
                className="size-6 shrink-0"
                onClick={() => onSendSteerNow(steer.id)}
                aria-label="Send now (interrupts current turn)"
              >
                <SendHorizontalIcon className="size-3" />
              </IconTooltipButton>
            )}
            {onRemoveSteer && (
              <IconTooltipButton
                tooltip="Remove"
                className="size-6 shrink-0"
                onClick={() => onRemoveSteer(steer.id)}
                aria-label="Remove queued message"
              >
                <XIcon className="size-3" />
              </IconTooltipButton>
            )}
          </div>
        );
      })}
    </div>
  );
};

type ClearConversationActionProps = {
  onClear: NonNullable<ChatViewProps["onClear"]>;
  isLoadingHistory: NonNullable<ChatViewProps["isLoadingHistory"]>;
};

const ClearConversationAction = ({ onClear, isLoadingHistory }: ClearConversationActionProps) => {
  const [open, setOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [failed, setFailed] = useState(false);

  const handleConfirm = async () => {
    if (clearing) return;
    setClearing(true);
    setFailed(false);
    try {
      await onClear();
      setOpen(false);
    } catch (error) {
      setFailed(true);
      log.logger("ui-mastra/chat").error("history clear error", { error: toError(error) });
    } finally {
      setClearing(false);
    }
  };

  return (
    <>
      <IconTooltipButton
        tooltip="Clear chat history for this thread"
        variant="outline"
        onClick={() => {
          setFailed(false);
          setOpen(true);
        }}
        disabled={isLoadingHistory}
        className="rounded-full [&_svg]:size-3"
        aria-label="Clear conversation"
      >
        <Trash2Icon className="size-3" />
      </IconTooltipButton>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Clear this conversation?"
        description={
          failed ? (
            <span role="alert">The chat history could not be cleared. Try again.</span>
          ) : (
            "This permanently deletes the chat history for this thread. This can't be undone."
          )
        }
        cancelProps={{ disabled: clearing }}
        confirmLabel={
          <>
            {clearing ? <Spinner className="size-3" /> : null}
            {clearing ? "Clearing..." : "Clear"}
          </>
        }
        confirmProps={{
          disabled: clearing,
          onClick: (event) => {
            event.preventDefault();
            void handleConfirm();
          },
        }}
      />
    </>
  );
};

type ChatComposerProps = {
  focusRequest: number;
  status: ChatViewProps["status"];
  sendMessage: ChatViewProps["sendMessage"];
  queuedSteers: NonNullable<ChatViewProps["queuedSteers"]>;
  onSendSteerNow: ChatViewProps["onSendSteerNow"];
  onRemoveSteer: ChatViewProps["onRemoveSteer"];
  onReorderSteers: ChatViewProps["onReorderSteers"];
  onStop: ChatViewProps["onStop"];
  models: ChatViewProps["models"];
  model: ChatViewProps["model"];
  onModelChange: ChatViewProps["onModelChange"];
  defaultModelName: ChatViewProps["defaultModelName"];
  defaultModelId: ChatViewProps["defaultModelId"];
  defaultModelLoading: ChatViewProps["defaultModelLoading"];
  workspaceLabel: ChatViewProps["workspaceLabel"];
  reasoningEffort: ChatViewProps["reasoningEffort"];
  onReasoningEffortChange: ChatViewProps["onReasoningEffortChange"];
  composerActions: ChatViewProps["composerActions"];
  modelSelectorActions: ChatViewProps["modelSelectorActions"];
  composerLeadingActions: ChatViewProps["composerLeadingActions"];
  allowAttachments: NonNullable<ChatViewProps["allowAttachments"]>;
  isLoadingHistory: NonNullable<ChatViewProps["isLoadingHistory"]>;
  onClear: ChatViewProps["onClear"];
  onExportConversation: ChatViewProps["onExportConversation"];
  onResumeFollow: () => void;
};

/** Internal message composer with queued steers and conversation actions. */
export const ChatComposer = ({
  focusRequest,
  status,
  sendMessage,
  queuedSteers,
  onSendSteerNow,
  onRemoveSteer,
  onReorderSteers,
  onStop,
  models,
  model,
  onModelChange,
  defaultModelName,
  defaultModelId,
  defaultModelLoading,
  workspaceLabel,
  reasoningEffort,
  onReasoningEffortChange,
  composerActions,
  modelSelectorActions,
  composerLeadingActions,
  allowAttachments,
  isLoadingHistory,
  onClear,
  onExportConversation,
  onResumeFollow,
}: ChatComposerProps) => {
  const [input, setInput] = useState("");
  const [files, setFiles] = useState<FileUIPart[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [isPreparingFiles, setIsPreparingFiles] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const inputId = useId();
  const dragDepthRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const inputGroupRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const resizeTextarea = useCallback(() => {
    autosizeComposerTextarea(inputGroupRef.current, textareaRef.current);
  }, []);

  useLayoutEffect(() => {
    resizeTextarea();
  }, [input, isLoadingHistory, resizeTextarea]);

  useLayoutEffect(() => {
    const group = inputGroupRef.current;
    if (!group) return;
    return observeComposerWidth(group, resizeTextarea);
  }, [resizeTextarea]);

  useLayoutEffect(() => {
    if (focusRequest === 0 || isLoadingHistory) return;
    textareaRef.current?.focus({ preventScroll: true });
  }, [focusRequest, isLoadingHistory]);

  const isRunning = isActiveChatStatus(status);
  const canStop = isRunning;
  const hasDraft = Boolean(input.trim() || files.length > 0);
  const submit = () => {
    const text = input.trim();
    if ((!text && files.length === 0) || isLoadingHistory || isPreparingFiles) return;
    sendMessage({ ...(text ? { text } : {}), ...(files.length > 0 ? { files } : {}) });
    setInput("");
    setFiles([]);
    setFileError(null);
    onResumeFollow();
  };

  const addFiles = async (selected: FileList | readonly File[] | null) => {
    if (!selected?.length) return;
    const selectedFiles = Array.from(selected);
    const imageFiles = selectedFiles.filter((file) => file.type.startsWith("image/"));
    if (imageFiles.length === 0) {
      setFileError("Only image files can be attached");
      return;
    }
    const remaining = MAX_COMPOSER_IMAGES - files.length;
    if (remaining <= 0) {
      setFileError(`You can attach up to ${MAX_COMPOSER_IMAGES} images`);
      return;
    }
    setIsPreparingFiles(true);
    setFileError(null);
    try {
      const next = await Promise.all(
        imageFiles.slice(0, remaining).map((file) => imageFileToUIPart(file)),
      );
      setFiles((current) => [...current, ...next]);
      if (selectedFiles.length !== imageFiles.length) {
        setFileError("Only image files were added");
      } else if (imageFiles.length > remaining) {
        setFileError(`Only the first ${remaining} images were added`);
      }
    } catch (error) {
      setFileError(errorMessage(error));
    } finally {
      setIsPreparingFiles(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const modelChangeable = Boolean(models && models.length > 0);
  return (
    <div data-slot="aui_composer-dock" className="shrink-0 bg-background">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
        className="mx-auto w-full max-w-4xl shrink-0 px-3 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-6"
      >
        <QueuedSteerList
          queuedSteers={queuedSteers}
          onSendSteerNow={onSendSteerNow}
          onRemoveSteer={onRemoveSteer}
          onReorderSteers={onReorderSteers}
        />
        <InputGroup
          ref={inputGroupRef}
          className={cn(
            "rounded-2xl border-border/80 shadow-sm transition-shadow focus-within:shadow-md",
            isDraggingFiles && "border-primary ring-2 ring-primary/20",
          )}
          onDragEnter={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            if (!allowAttachments) return;
            dragDepthRef.current += 1;
            setIsDraggingFiles(true);
          }}
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            if (!allowAttachments) {
              event.dataTransfer.dropEffect = "none";
              return;
            }
            event.dataTransfer.dropEffect = "copy";
          }}
          onDragLeave={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
            if (dragDepthRef.current === 0) setIsDraggingFiles(false);
          }}
          onDrop={(event) => {
            event.preventDefault();
            dragDepthRef.current = 0;
            setIsDraggingFiles(false);
            if (allowAttachments) void addFiles(event.dataTransfer.files);
          }}
        >
          {allowAttachments && files.length > 0 && (
            <InputGroupAddon
              align="block-start"
              className="max-w-full justify-start gap-2 overflow-x-auto pb-0"
            >
              {files.map((file, index) => (
                <div
                  key={`${file.filename ?? "image"}-${index}`}
                  className="group relative size-20 shrink-0 overflow-hidden rounded-xl border border-border bg-muted"
                >
                  <img
                    src={file.url}
                    alt={file.filename || "Attached image"}
                    className="size-full object-cover"
                  />
                  <Button
                    type="button"
                    size="icon"
                    variant="secondary"
                    className="absolute right-0.5 top-0.5 size-5 rounded-full opacity-90"
                    onClick={() =>
                      setFiles((current) => current.filter((_, item) => item !== index))
                    }
                    aria-label={`Remove ${file.filename || "image"}`}
                  >
                    <XIcon className="size-3" />
                  </Button>
                </div>
              ))}
            </InputGroupAddon>
          )}
          <InputGroupTextarea
            id={`${inputId}-message`}
            name="message"
            ref={textareaRef}
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onMouseDown={(event) => {
              if (event.button !== 0 || document.activeElement === event.currentTarget) return;
              event.currentTarget.focus({ preventScroll: true });
              event.preventDefault();
            }}
            onPaste={(event) => {
              if (!allowAttachments) return;
              const pastedImages = Array.from(event.clipboardData.files).filter((file) =>
                file.type.startsWith("image/"),
              );
              if (pastedImages.length === 0) return;
              event.preventDefault();
              void addFiles(pastedImages);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
            placeholder="Send a message..."
            rows={1}
            className="aui-composer-input field-sizing-fixed min-h-10 max-h-[min(12rem,35dvh)] w-full flex-none overflow-y-auto px-4 pb-2 pt-4 text-base sm:text-sm"
          />
          {allowAttachments && fileError && (
            <div className="px-4 text-xs text-destructive" role="alert">
              {fileError}
            </div>
          )}
          <InputGroupAddon
            align="block-end"
            className="@container flex w-full flex-row flex-nowrap items-center justify-between gap-2 px-3 pb-3 pt-1"
          >
            <div className="flex shrink-0 items-center gap-2">
              {allowAttachments && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    onChange={(event) => void addFiles(event.currentTarget.files)}
                  />
                  <IconTooltipButton
                    tooltip="Upload images"
                    variant="outline"
                    className="rounded-full [&_svg]:size-3"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={
                      isLoadingHistory || isPreparingFiles || files.length >= MAX_COMPOSER_IMAGES
                    }
                  >
                    {isPreparingFiles ? (
                      <Spinner className="size-3" />
                    ) : (
                      <ImagePlusIcon className="size-3" />
                    )}
                  </IconTooltipButton>
                </>
              )}
              {composerLeadingActions}
              {onExportConversation && (
                <ExportMenu
                  onExport={(format) => void onExportConversation(format)}
                  iconOnly
                  tooltip="Export conversation"
                  disabled={isLoadingHistory}
                />
              )}
              {onClear && (
                <ClearConversationAction onClear={onClear} isLoadingHistory={isLoadingHistory} />
              )}
            </div>
            <div className="ml-auto flex min-w-0 flex-1 items-center justify-end gap-1.5">
              {composerActions}
              <div className="flex min-w-0 items-center gap-1.5">
                {workspaceLabel ? (
                  <Badge
                    variant="outline"
                    data-slot="workspace-indicator"
                    title={workspaceLabel}
                    aria-label={`Development workspace: ${workspaceLabel}`}
                    className={cn(
                      "max-w-36 shrink truncate rounded-full bg-muted/40 px-2 py-0.5 text-[10px] font-normal text-muted-foreground",
                      // The model menu names the workspace too, so a narrow composer drops this.
                      onModelChange && modelChangeable && "@max-sm:hidden",
                    )}
                  >
                    {workspaceLabel}
                  </Badge>
                ) : null}
                {onModelChange &&
                  (modelChangeable ? (
                    <ModelSelector
                      models={models ?? []}
                      model={model}
                      defaultModelName={defaultModelName}
                      defaultModelId={defaultModelId}
                      defaultModelLoading={defaultModelLoading}
                      reasoningEffort={reasoningEffort}
                      onReasoningEffortChange={onReasoningEffortChange}
                      onModelChange={onModelChange}
                      actions={modelSelectorActions}
                      workspaceLabel={workspaceLabel}
                    />
                  ) : (
                    <span className="flex max-w-[180px] items-center gap-1.5 truncate px-2 text-xs text-muted-foreground">
                      {defaultModelLoading ? (
                        <>
                          <Spinner className="size-3 shrink-0" />
                          <span className="sr-only">Loading default model</span>
                        </>
                      ) : (
                        defaultModelName || "Default"
                      )}
                    </span>
                  ))}
              </div>
              {canStop && onStop && !hasDraft ? (
                <InputGroupButton
                  type="button"
                  size="icon-sm"
                  variant="default"
                  onClick={() => onStop()}
                  aria-label="Stop response"
                  className="shrink-0 rounded-full"
                >
                  <SquareIcon className="size-3 fill-current" />
                </InputGroupButton>
              ) : (
                <InputGroupButton
                  type="submit"
                  size="icon-sm"
                  variant="default"
                  disabled={!hasDraft || isLoadingHistory || isPreparingFiles}
                  aria-label={isRunning ? "Queue message" : "Send message"}
                  className="shrink-0 rounded-full"
                >
                  <SendIcon className="size-3" />
                </InputGroupButton>
              )}
            </div>
          </InputGroupAddon>
        </InputGroup>
      </form>
    </div>
  );
};
