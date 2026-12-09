/** Run a local checkout lazily, provision a release, or use an external service. */
import { slides } from "@dbx-tools/appkit-slides";
import { SLIDES_SOURCE_DIR_ENV } from "@dbx-tools/shared-slides";

/** Publish the managed iframe host and optional raw MCP passthrough. */
export function createSlidesDemoComposition() {
  const serviceUrl = process.env.DBX_SLIDES_URL;
  const sourceDir = process.env[SLIDES_SOURCE_DIR_ENV];
  const mcpUrl = process.env.DBX_SLIDES_MCP_URL;
  return slides({
    ...(sourceDir ? { sidecar: { cwd: sourceDir } } : {}),
    ...(serviceUrl ? { serviceUrl: new URL(serviceUrl) } : {}),
    ...(mcpUrl ? { mcpUrl: new URL(mcpUrl) } : {}),
  });
}
