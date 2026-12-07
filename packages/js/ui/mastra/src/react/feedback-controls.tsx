import {
  Button,
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  Textarea,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  cn,
} from "@databricks/appkit-ui/react";
import { IconTooltipButton } from "@dbx-tools/ui/react";
import { MessageSquareTextIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react";
import { useRef, useState } from "react";
import type { FeedbackSubmission, FeedbackValue } from "./types.ts";

/** Render per-message rating controls and a dedicated written-feedback modal. */
export const FeedbackControls = ({
  mode = "mlflow",
  request,
  value,
  onSubmit,
}: {
  /** Server-selected feedback destination. */
  mode?: "mlflow" | "genie";
  /** Original user request required by Genie feedback. */
  request?: string;
  /** Last thumbs the user chose, so the active button stays highlighted. */
  value?: FeedbackValue;
  onSubmit: (submission: FeedbackSubmission) => void | Promise<void>;
}) => {
  const [open, setOpen] = useState(false);
  const [comment, setComment] = useState("");
  const [sending, setSending] = useState(false);
  const commentTriggerRef = useRef<HTMLButtonElement>(null);
  const restoreTriggerFocusRef = useRef(false);
  const genieRequest = request?.trim();
  const canComment = mode === "mlflow" || Boolean(value && genieRequest);

  if (mode === "genie" && !genieRequest) return null;

  const submitRating = (rating: FeedbackValue) => {
    if (mode === "genie") {
      if (!genieRequest) return;
      void onSubmit({ value: rating, request: genieRequest });
      return;
    }
    void onSubmit({ value: rating });
  };

  const submitComment = async () => {
    const text = comment.trim();
    if (!text || sending) return;
    if (mode === "genie" && (!value || !genieRequest)) return;
    setSending(true);
    try {
      await onSubmit({
        ...(mode === "genie" ? { value, request: genieRequest } : {}),
        comment: text,
      });
      setComment("");
      setOpen(false);
    } finally {
      setSending(false);
    }
  };

  return (
    <>
      <IconTooltipButton
        tooltip="Good response"
        className={cn(value === "up" && "text-success")}
        aria-pressed={value === "up"}
        onClick={() => submitRating("up")}
      >
        <ThumbsUpIcon className="size-3" />
      </IconTooltipButton>
      <IconTooltipButton
        tooltip="Bad response"
        className={cn(value === "down" && "text-destructive")}
        aria-pressed={value === "down"}
        onClick={() => submitRating("down")}
      >
        <ThumbsDownIcon className="size-3" />
      </IconTooltipButton>
      {canComment && (
        <Dialog open={open} onOpenChange={setOpen}>
          <Tooltip>
            <TooltipTrigger asChild>
              <DialogTrigger asChild>
                <Button
                  ref={commentTriggerRef}
                  type="button"
                  size="icon"
                  variant="ghost"
                  className="size-7"
                  aria-label="Leave written feedback"
                  onPointerDown={() => {
                    restoreTriggerFocusRef.current = false;
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      restoreTriggerFocusRef.current = true;
                    }
                  }}
                >
                  <MessageSquareTextIcon className="size-3" />
                </Button>
              </DialogTrigger>
            </TooltipTrigger>
            {!open && <TooltipContent>Leave written feedback</TooltipContent>}
          </Tooltip>
          <DialogContent
            className="max-h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] overflow-y-auto sm:max-w-md"
            onPointerDownCapture={() => {
              restoreTriggerFocusRef.current = false;
            }}
            onPointerDownOutside={() => {
              restoreTriggerFocusRef.current = false;
            }}
            onKeyDownCapture={(event) => {
              if (event.key === "Escape") restoreTriggerFocusRef.current = true;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              requestAnimationFrame(() => {
                if (restoreTriggerFocusRef.current) commentTriggerRef.current?.focus();
                else commentTriggerRef.current?.blur();
                restoreTriggerFocusRef.current = false;
              });
            }}
          >
            <DialogHeader>
              <DialogTitle>Share feedback</DialogTitle>
            </DialogHeader>
            <Textarea
              value={comment}
              maxLength={5_000}
              onChange={(event) => setComment(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  void submitComment();
                }
              }}
              placeholder="Add details about this response"
              rows={5}
              autoFocus
            />
            <DialogFooter>
              <Button
                type="button"
                disabled={!comment.trim() || sending}
                onClick={() => void submitComment()}
              >
                {sending ? "Sending..." : "Send feedback"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};
