/** Connect the demo to the independently managed slides service. */
import { slides } from "@dbx-tools/appkit-slides";

/** Publish the external iframe host and optional raw MCP passthrough. */
export function createSlidesDemoComposition() {
  const mcpUrl = process.env.TURBOSLIDE_MCP_URL;
  return slides({
    serviceUrl: new URL(process.env.TURBOSLIDE_URL ?? "http://127.0.0.1:4321/"),
    mcpUrl: mcpUrl ? new URL(mcpUrl) : false,
  });
}
