import type { CliServiceCommand } from "./definition.ts";
import { SERVICE_START_NODE_ENV } from "./environment.ts";

/** Capture the host's current runtime mode before applying command overrides. */
export function serviceExecuteEnv(
  command: CliServiceCommand,
  serviceStartEnvironment: NodeJS.ProcessEnv,
): NodeJS.ProcessEnv {
  const env = { ...serviceStartEnvironment, ...command.environment };
  const nodeEnv = serviceStartEnvironment.NODE_ENV;
  if (nodeEnv === undefined) delete env[SERVICE_START_NODE_ENV];
  else env[SERVICE_START_NODE_ENV] = nodeEnv;
  return env;
}
