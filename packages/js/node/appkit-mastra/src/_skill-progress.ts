import { randomUUID } from "node:crypto";
import { errorMessage } from "@dbx-tools/shared-core";
import { AGENT_STATUS_PART_TYPE, type AgentStatusPartData } from "@dbx-tools/shared-mastra";
import type { InputProcessor } from "@mastra/core/processors";
import type { Workspace } from "@mastra/core/workspace";

/** Avoid flashing an activity row for already-cached request-scoped skills. */
export const SKILL_DISCOVERY_PROGRESS_DELAY_MS = 300;

/** Report only the native request-scoping wait, leaving background refresh to Mastra. */
export function skillDiscoveryProgressProcessor(workspace: Workspace): InputProcessor {
  return {
    id: "skill-discovery-progress",
    async processInputStep({ stepNumber, requestContext, writer, abortSignal }) {
      const skills = workspace.skills;
      if (
        stepNumber !== 0 ||
        !requestContext ||
        !writer ||
        !skills?.getScoped ||
        abortSignal?.aborted
      ) {
        return;
      }
      const id = randomUUID();
      let visible = false;
      let finished = false;
      let writes = Promise.resolve();
      const emit = (status: AgentStatusPartData["status"], detail?: string) => {
        const data: AgentStatusPartData = {
          id,
          label: "Discovering skills",
          presentation: { kind: "setup" },
          status,
          ...(detail ? { detail } : {}),
        };
        writes = writes.then(async () => {
          try {
            await writer.custom({ type: AGENT_STATUS_PART_TYPE, data });
          } catch {}
        });
      };
      const timer = setTimeout(() => {
        if (abortSignal?.aborted) return;
        visible = true;
        emit("running", "Loading available workspace skills");
      }, SKILL_DISCOVERY_PROGRESS_DELAY_MS);
      const finish = (status: AgentStatusPartData["status"], detail?: string) => {
        clearTimeout(timer);
        if (finished) return;
        finished = true;
        if (visible) emit(status, detail);
      };
      const onAbort = () => finish("cancelled", "Skill discovery interrupted");
      abortSignal?.addEventListener("abort", onAbort, { once: true });
      try {
        await skills.getScoped({ requestContext });
        finish("complete", "Workspace skills ready");
      } catch (error) {
        finish("error", errorMessage(error));
        throw error;
      } finally {
        clearTimeout(timer);
        abortSignal?.removeEventListener("abort", onAbort);
        await writes;
      }
    },
  };
}
