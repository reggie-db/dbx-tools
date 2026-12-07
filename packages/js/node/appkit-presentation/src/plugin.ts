/** Opt-in composition boundary for presentation operations in AppKit. */
import { filesystems, type MastraFileSystemAdapter } from "@dbx-tools/appkit-mastra";
import type { PresentationRuntime } from "@dbx-tools/presentation";

/** Host-owned resources required before presentation registration. */
export interface PresentationPluginOptions {
  /** Durable and authorized presentation runtime. */
  readonly runtime: PresentationRuntime;
}

/** Reuse AppKit Mastra's filesystem adapter for presentation workflow workspaces. */
export function presentationWorkflowFilesystem(
  runtime: PresentationRuntime,
): MastraFileSystemAdapter {
  return filesystems(runtime.files, {
    id: `presentation-${runtime.namespace}`,
    name: "PresentationFileSystem",
    displayName: "Presentation files",
    description: "Authorized presentation content and artifacts",
  });
}
