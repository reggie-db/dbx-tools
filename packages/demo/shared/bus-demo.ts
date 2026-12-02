/** Browser-safe route contract for the demo message-bus plugin. */

import { z } from "zod";

/** Registered AppKit plugin name for the message-bus demo. */
export const BUS_DEMO_PLUGIN_NAME = "bus-demo";

/** Default AppKit mount for the message-bus demo. */
export const BUS_DEMO_BASE_PATH = `/api/${BUS_DEMO_PLUGIN_NAME}`;

/** Mount-relative routes owned by the message-bus demo. */
export const BUS_DEMO_ROUTES = {
  messages: "/messages",
  events: "/events",
} as const;

/** Browser configuration published by the message-bus demo plugin. */
export const BusDemoClientConfigSchema = z
  .object({
    basePath: z
      .string()
      .trim()
      .min(1)
      .describe("Mounted API route prefix for the message-bus demo plugin."),
  })
  .strict()
  .describe("Browser configuration published by the message-bus demo plugin.");

/** Validated browser configuration for the message-bus demo plugin. */
export type BusDemoClientConfig = z.infer<typeof BusDemoClientConfigSchema>;

/** Build one message-bus endpoint from the plugin's published mount. */
export function busDemoUrl(
  route: (typeof BUS_DEMO_ROUTES)[keyof typeof BUS_DEMO_ROUTES],
  basePath: string = BUS_DEMO_BASE_PATH,
): string {
  return `${basePath.replace(/\/+$/, "")}${route}`;
}
