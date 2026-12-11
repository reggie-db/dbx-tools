/** Service execution environment passed to managed processes. */

/** Original NODE_ENV captured before applying a service command's environment overrides. */
export const SERVICE_START_NODE_ENV = "DBX_TOOLS_SERVICE_START_NODE_ENV";

/**
 * Return a subprocess environment with the service-start NODE_ENV restored.
 *
 * An absent saved value removes NODE_ENV; an empty saved value remains empty.
 * The transport variable is removed without changing the supplied environment.
 */
export function serviceStartEnv(environment: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = { ...environment };
  const nodeEnv = env[SERVICE_START_NODE_ENV];
  if (nodeEnv === undefined) delete env.NODE_ENV;
  else env.NODE_ENV = nodeEnv;
  delete env[SERVICE_START_NODE_ENV];
  return env;
}
