/** Hand off a connected PostgreSQL stream after node-postgres completes authentication. */

import { Client, type ClientConfig } from "pg";

/** Startup fields present in pg at runtime but absent from its public declarations. */
type StartupClient = Client & {
  processID: number;
  secretKey: number;
  getStartupConf(): Record<string, string>;
};

/**
 * Connect with the caller's startup parameters and return the authenticated stream
 * and backend state. The caller owns the stream and must destroy it when finished.
 */
export async function connectPostgresStream(
  config: ClientConfig,
  startup: Record<string, string>,
  onError: (error: Error) => void,
) {
  const client = new Client(config) as StartupClient;
  const parameters = new Map<string, string>();
  client.getStartupConf = () => startup;
  client.on("error", onError);
  client.connection.on("parameterStatus", ({ parameterName, parameterValue }) => {
    parameters.set(parameterName, parameterValue);
  });
  await client.connect();
  const socket = client.connection.stream;
  socket.removeAllListeners("data");
  return {
    socket,
    parameters,
    processId: client.processID,
    secretKey: client.secretKey,
    transactionStatus: client.getTransactionStatus() ?? "I",
  };
}
