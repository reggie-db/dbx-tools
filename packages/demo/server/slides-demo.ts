/** Start the native runtime lazily or connect an independently managed service. */
import { slides } from "@dbx-tools/appkit-slides";

/** Publish the managed iframe host and optional raw MCP passthrough. */
export function createSlidesDemoComposition() {
  const serviceUrl = process.env.DBX_SLIDES_URL;
  const mcpUrl = process.env.DBX_SLIDES_MCP_URL;
  return slides({
    ...(serviceUrl ? { serviceUrl: new URL(serviceUrl) } : {}),
    ...(mcpUrl ? { mcpUrl: new URL(mcpUrl) } : {}),
  });
}
