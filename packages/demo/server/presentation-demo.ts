/** Connect the demo to the independently managed presentation service. */
import { presentation } from "@dbx-tools/appkit-presentation";

/** Publish the external iframe host and optional raw MCP passthrough. */
export function createPresentationDemoComposition() {
  const mcpUrl = process.env.TURBOSLIDE_MCP_URL;
  return presentation({
    serviceUrl: new URL(process.env.TURBOSLIDE_URL ?? "http://127.0.0.1:4321/"),
    mcpUrl: mcpUrl ? new URL(mcpUrl) : false,
  });
}
