/**
 * Bun preload entrypoint for development-only local package linking.
 *
 * @module
 */

import { configUtils } from "@dbx-tools/core";
import { DEV_LINK_OPTIONS_ENV, DevLinkPreloadOptionsSchema } from "../link/options.ts";
import { registerLocalPackages } from "../link/register.ts";

function explicitOptions(): unknown {
  const value = process.env[DEV_LINK_OPTIONS_ENV];
  if (!value) return undefined;
  try {
    return JSON.parse(value);
  } catch (error) {
    throw new Error(`${DEV_LINK_OPTIONS_ENV} must contain valid JSON`, { cause: error });
  }
}

const supplied = explicitOptions();
const options = configUtils.resolveOpts(
  DevLinkPreloadOptionsSchema,
  supplied === undefined ? undefined : DevLinkPreloadOptionsSchema.parse(supplied),
);

/**
 * Registration performed by this preload, or `undefined` when development
 * linking is gated off.
 */
export const registration =
  process.env.NODE_ENV === "development" && options.link
    ? await registerLocalPackages(options)
    : undefined;
