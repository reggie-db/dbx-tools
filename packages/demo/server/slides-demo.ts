/** Provision slides on demand, or use an explicitly configured external service. */
import { join } from "node:path";
import { slides } from "@dbx-tools/appkit-slides";

/** Publish the managed iframe host and optional raw MCP passthrough. */
export function createSlidesDemoComposition() {
  const serviceUrl = process.env.DBX_SLIDES_URL;
  const sourceDir = process.env.DBX_TOOLS_SLIDES_SOURCE_DIR;
  const mcpUrl = process.env.DBX_SLIDES_MCP_URL;
  return slides({
    ...(sourceDir
      ? { sidecar: { cwd: sourceDir, args: ["--deck", join(sourceDir, "decks/gt-brand")] } }
      : {}),
    ...(serviceUrl ? { serviceUrl: new URL(serviceUrl) } : {}),
    mcpUrl: mcpUrl ? new URL(mcpUrl) : false,
  });
}
