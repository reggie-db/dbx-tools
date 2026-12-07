import type { Plugin } from "@databricks/appkit";
import { injectRequestTags } from "@dbx-tools/appkit";
import { AUTH_BASE_PATH } from "@dbx-tools/shared-auth";
import { log } from "@dbx-tools/shared-core";
import {
  gateRequest,
  isTunnelHost,
  loginPageHtml,
  loginReturnTo,
  requestReturnTo,
  requestTunnelTraceTags,
  sendWebResponse,
  toHeaderPolicy,
  unauthorizedBody,
  wantsHostedLogin,
  wantsLoginPage,
  webRequest,
  type GateOptions,
} from "@dbx-tools/tunnel";
import type { RequestHandler } from "express";

const logger = log.logger("tunnel:gate");

/** Mount the shared gate and AppKit request trace tags before application routes. */
export function mountGate(
  opts: GateOptions,
  addMiddleware: Pick<NonNullable<Plugin["context"]>, "addMiddleware">["addMiddleware"],
): void {
  const { gate, publicDomain, forwardHeaders, gatePaths, brandName, passkeyNamePrefix } = opts;
  const headerPolicy = toHeaderPolicy(forwardHeaders);
  logger.debug("gate mounted", { publicDomain, forward: headerPolicy.patterns, gatePaths });

  // Better Auth and the compatibility routes share one fetch-compatible
  // handler in both hosting modes.
  const authHandler = (async (req, res) => {
    if (!isTunnelHost(req, publicDomain)) {
      const path = (req.url ?? "/").split("?")[0] ?? "/";
      if (path.endsWith("/status")) {
        res.status(200).json({ authenticated: false, enabled: false, passkeysEnabled: false });
      } else {
        res.status(404).json({ error: "not found" });
      }
      return;
    }
    if (wantsHostedLogin(req)) {
      res
        .status(200)
        .type("html")
        .send(
          loginPageHtml({
            brandName: brandName ?? "Databricks App",
            passkeyNamePrefix,
            returnTo: loginReturnTo(req),
          }),
        );
      return;
    }
    await sendWebResponse(res, await gate.handler(webRequest(req)));
  }) as RequestHandler;
  addMiddleware(AUTH_BASE_PATH, authHandler);

  // --- The gate middleware (runs before static + the app's /api handlers) ---

  const gateMiddleware = (async (req, res, next) => {
    injectRequestTags(req, requestTunnelTraceTags(req));
    const action = await gateRequest(req, { gate, publicDomain, headerPolicy, gatePaths });
    if (action === "deny" && wantsLoginPage(req)) {
      res
        .status(401)
        .type("html")
        .send(
          loginPageHtml({
            brandName: brandName ?? "Databricks App",
            passkeyNamePrefix,
            returnTo: requestReturnTo(req),
          }),
        );
    } else if (action === "deny") {
      res.status(401).json(unauthorizedBody(req));
    } else {
      next();
    }
  }) as RequestHandler;

  addMiddleware("/", gateMiddleware);
}
