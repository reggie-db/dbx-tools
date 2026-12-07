/** Host-owned editor shell around the native presentation stage. */
import { Editor as NativeEditor } from "@dbx-tools/presentation-engine-browser/viewer/src/Editor";
import type { PresentationDocument } from "@dbx-tools/shared-presentation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import "./presentation-editor.css";

export interface PresentationEditorProps {
  readonly document: PresentationDocument;
  readonly activeSlideId: string;
  readonly onActiveSlideChange: (slideId: string) => void;
  readonly onDispatch: (
    action: string,
    input: Record<string, unknown>,
  ) => Promise<unknown> | unknown;
  readonly onAddSlide?: () => void;
  readonly onRemoveSlide?: (slideId: string) => void;
  readonly onMoveSlide?: (slideId: string, direction: -1 | 1) => void;
  readonly onAlign?: () => void;
  readonly onDistribute?: () => void;
  readonly onUndo?: () => void;
  readonly onRedo?: () => void;
  readonly stage?: ReactNode;
}

export function PresentationEditor({
  document,
  activeSlideId,
  onActiveSlideChange,
  onDispatch,
  onAddSlide,
  onRemoveSlide,
  onMoveSlide,
  onAlign,
  onDistribute,
  onUndo,
  onRedo,
  stage,
}: PresentationEditorProps) {
  const [notesOpen, setNotesOpen] = useState(false);
  const [present, setPresent] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const expandButton = useRef<HTMLButtonElement>(null);
  const slideIds = document.deck.sections.flatMap((section) => section.slideIds);
  const activeIndex = Math.max(0, slideIds.indexOf(activeSlideId));
  useEffect(() => {
    if (!expanded) expandButton.current?.focus();
  }, [expanded]);
  useEffect(() => {
    if (!expanded) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [expanded]);
  const nativeStage = (
    <NativeEditor
      document={document}
      slideId={activeSlideId}
      theme={document.deck.theme}
      assetBase=""
      stageSize={{ width: 1280, height: 720 }}
      index={activeIndex}
      total={slideIds.length}
      present={present}
      narrow={false}
      dispatch={onDispatch}
      onUndo={onUndo}
      onRedo={onRedo}
    />
  );
  const content = (
    <section className="presentation-editor" aria-label="Presentation editor">
      <aside className="presentation-filmstrip" aria-label="Slides">
        {slideIds.map((slideId, index) => (
          <div key={slideId} className="presentation-filmstrip-item">
            <button
              type="button"
              aria-current={slideId === activeSlideId ? "page" : undefined}
              onClick={() => onActiveSlideChange(slideId)}
            >
              {index + 1}. {document.slides[slideId]?.id ?? slideId}
            </button>
            <button
              type="button"
              aria-label={`Move ${slideId} up`}
              onClick={() => onMoveSlide?.(slideId, -1)}
            >
              ↑
            </button>
            <button
              type="button"
              aria-label={`Move ${slideId} down`}
              onClick={() => onMoveSlide?.(slideId, 1)}
            >
              ↓
            </button>
            <button
              type="button"
              aria-label={`Remove ${slideId}`}
              onClick={() => onRemoveSlide?.(slideId)}
            >
              ×
            </button>
          </div>
        ))}
        <button type="button" onClick={onAddSlide}>
          Add slide
        </button>
      </aside>
      <div className="presentation-workspace">
        <div className="presentation-toolbar" role="toolbar" aria-label="Presentation controls">
          <button type="button" onClick={onAlign}>
            Align
          </button>
          <button type="button" onClick={onDistribute}>
            Distribute
          </button>
          <button type="button" onClick={onUndo}>
            Undo
          </button>
          <button type="button" onClick={onRedo}>
            Redo
          </button>
          <button
            type="button"
            aria-pressed={notesOpen}
            onClick={() => setNotesOpen((value) => !value)}
          >
            Notes
          </button>
          <button
            type="button"
            aria-pressed={present}
            onClick={() => setPresent((value) => !value)}
          >
            Preview
          </button>
          {!expanded ? (
            <button ref={expandButton} type="button" onClick={() => setExpanded(true)}>
              Expand editor
            </button>
          ) : null}
          {expanded ? (
            <button type="button" onClick={() => setExpanded(false)}>
              Close editor
            </button>
          ) : null}
        </div>
        <div className="presentation-stage">{stage ?? nativeStage}</div>
        {notesOpen ? (
          <textarea
            aria-label="Speaker notes"
            defaultValue={document.slides[activeSlideId]?.notes ?? ""}
          />
        ) : null}
      </div>
    </section>
  );
  return expanded ? (
    <div
      className="presentation-editor-dialog"
      role="dialog"
      aria-modal="true"
      aria-label="Expanded presentation editor"
    >
      {content}
    </div>
  ) : (
    content
  );
}
