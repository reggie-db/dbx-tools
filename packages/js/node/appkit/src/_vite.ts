import { defineManifest, Plugin, toPlugin, type PluginManifest } from "@databricks/appkit";
import { isLevelEnabled } from "@dbx-tools/shared-core";
import type { Plugin as VitePlugin } from "vite";

class AppVitePlugin extends Plugin {
  static manifest = defineManifest<"dbxToolsVite">({
    name: "dbxToolsVite",
    displayName: "Application Vite Configuration",
    description: "Applies shared Vite development logging policy.",
    stability: "beta",
    hidden: true,
    resources: { required: [], optional: [] },
  } satisfies PluginManifest<"dbxToolsVite">);

  vitePlugins(): VitePlugin[] {
    return [
      {
        name: this.name,
        apply: "serve",
        async config() {
          if (isLevelEnabled("debug")) return {};
          const { createLogger } = await import("vite");
          return { logLevel: "silent", customLogger: createLogger("silent") };
        },
      },
    ];
  }
}

/** Internal development configuration registered by createApp. */
export const appVite = toPlugin(AppVitePlugin);
