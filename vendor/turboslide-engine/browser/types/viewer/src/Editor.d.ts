import type { ReactNode } from "react";
import type { DeckDocument } from "@dbx-tools/presentation-engine-schema/deck";
export interface EditorProps {
  document: DeckDocument;
  slideId: string;
  theme: string;
  assetBase: string;
  stageSize: { width: number; height: number };
  index: number;
  total: number;
  present?: boolean;
  narrow: boolean;
  dispatch: (id: string, input: Record<string, unknown>) => Promise<unknown> | unknown;
  onError?: (error: unknown) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  overlay?: (view: unknown) => ReactNode;
}
export declare function Editor(props: EditorProps): ReactNode;
