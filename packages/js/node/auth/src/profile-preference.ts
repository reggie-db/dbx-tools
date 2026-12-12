import type { DatabricksProfileSummary } from "@dbx-tools/shared-auth";

import { authLogger } from "./_logging.ts";
import { DatabricksAuthOptionsSchema, type DatabricksAuthOptions } from "./config.ts";

const logger = authLogger("profile-selection");

/** Select within already target-scoped candidates; preserve the selected profile on ties. */
export function selectPreferredProfile<
  T extends Pick<DatabricksProfileSummary, "name" | "authType">,
>(
  profiles: readonly T[],
  selected: string | undefined,
  options: Pick<DatabricksAuthOptions, "preferAuthType" | "preferUserToMachine"> = {},
): T | undefined {
  const order = DatabricksAuthOptionsSchema.shape.preferAuthType.parse(options.preferAuthType);
  const current = profiles.find(({ name }) => name === selected);
  let result = current;
  let reason = options.preferUserToMachine === false ? "disabled" : "no-listed-auth-type";
  if (options.preferUserToMachine !== false) {
    for (const authType of order) {
      const matches = profiles.filter((profile) => profile.authType === authType);
      if (!matches.length) continue;
      result = matches.length === 1 ? matches[0] : current;
      reason = matches.length === 1 ? "preferred-auth-type" : "winning-auth-type-ambiguous";
      break;
    }
  }
  logger.debug("applied Databricks auth-type preference", {
    preferAuthType: order,
    originalProfile: selected,
    profile: result?.name,
    authType: result?.authType,
    reason,
  });
  return result;
}
