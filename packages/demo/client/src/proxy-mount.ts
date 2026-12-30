/**
 * Mount path of a path proxy that serves the dev client, such as `/proxy/demo`, read from the
 * `<base>` element the Vite override adds. Undefined when the app is served from its own origin.
 */
export const PROXY_MOUNT = document.querySelector("base")?.getAttribute("href")?.replace(/\/$/, "");
