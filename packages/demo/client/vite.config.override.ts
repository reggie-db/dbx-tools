import { defineConfig, type UserConfig } from "vite";

// Set when a path proxy such as `/proxy/demo/` serves the dev client. The proxy strips the mount
// before forwarding and does not expose Vite's separate hot-reload port.
const base = process.env.VITE_BASE_URL;

const mounted: UserConfig = {
  base,
  server: { hmr: false },
  plugins: [
    {
      name: "demo:proxy-base",
      // Relative page assets and the router resolve against the mount, not the current route.
      transformIndexHtml: () => [{ tag: "base", attrs: { href: base }, injectTo: "head-prepend" }],
    },
  ],
};

export default defineConfig(base ? mounted : {});
