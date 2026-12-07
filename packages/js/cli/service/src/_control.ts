import { rm } from "node:fs/promises";
import { connect, createServer, type Server, type Socket } from "node:net";

import { z } from "zod";

export const ServiceControlCommandSchema = z
  .enum(["status", "stop"])
  .describe("Operation requested from the current user's CLI service host.");

export type ServiceControlCommand = z.infer<typeof ServiceControlCommandSchema>;

export const ServiceControlRequestSchema = z
  .object({ command: ServiceControlCommandSchema })
  .readonly()
  .describe("Newline-delimited CLI service control request.");

const ProcessIdSchema = z.number().int().positive().describe("Operating system process ID.");

export const ServiceControlResponseSchema = z
  .object({
    running: z.literal(true).describe("Whether the responding CLI service host is running."),
    pid: ProcessIdSchema.describe("Process ID of the responding CLI service host."),
    servicePid: ProcessIdSchema.optional().describe(
      "Process ID of the managed command when it has started.",
    ),
  })
  .readonly()
  .describe("Current process state reported by a running CLI service host.");

export type ServiceControlResponse = z.infer<typeof ServiceControlResponseSchema>;

const connections = new WeakMap<Server, Set<Socket>>();

export async function requestServiceControl(
  address: string,
  command: ServiceControlCommand,
  timeoutMilliseconds = 500,
): Promise<ServiceControlResponse | undefined> {
  return new Promise((resolve, reject) => {
    const socket = connect(address);
    let response = "";
    const timeout = setTimeout(() => {
      socket.destroy();
      resolve(undefined);
    }, timeoutMilliseconds);
    socket.setEncoding("utf8");
    socket.once("connect", () => {
      socket.write(`${JSON.stringify({ command })}\n`);
    });
    socket.on("data", (chunk: string) => {
      response += chunk;
    });
    socket.once("end", () => {
      clearTimeout(timeout);
      if (!response.trim()) {
        resolve(undefined);
        return;
      }
      try {
        const parsed = ServiceControlResponseSchema.safeParse(JSON.parse(response));
        resolve(parsed.success ? parsed.data : undefined);
      } catch (error) {
        reject(error);
      }
    });
    socket.once("error", (error: NodeJS.ErrnoException) => {
      clearTimeout(timeout);
      if (["ECONNREFUSED", "ENOENT", "ENOTSOCK", "EPIPE"].includes(error.code ?? "")) {
        resolve(undefined);
        return;
      }
      reject(error);
    });
  });
}

export async function listenForServiceControl(
  address: string,
  status: () => ServiceControlResponse,
  stop: () => void,
): Promise<Server> {
  const sockets = new Set<Socket>();
  const server = createServer((socket) => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
    socket.on("error", () => socket.destroy());
    handleConnection(socket, status, stop);
  });
  connections.set(server, sockets);
  try {
    await listen(server, address);
    return server;
  } catch (error) {
    if (isWindowsPipe(address) || (error as NodeJS.ErrnoException).code !== "EADDRINUSE") {
      throw error;
    }
    if ((await requestServiceControl(address, "status")) !== undefined) {
      throw new Error(`service control address is already active: ${address}`);
    }
    await rm(address, { force: true });
    await listen(server, address);
    return server;
  }
}

export async function closeServiceControl(server: Server, address: string): Promise<void> {
  const closed = new Promise<void>((resolve) => server.close(() => resolve()));
  for (const socket of connections.get(server) ?? []) socket.destroySoon();
  await closed;
  connections.delete(server);
  if (!isWindowsPipe(address)) await rm(address, { force: true });
}

function handleConnection(
  socket: Socket,
  status: Parameters<typeof listenForServiceControl>[1],
  stop: Parameters<typeof listenForServiceControl>[2],
): void {
  let request = "";
  socket.setEncoding("utf8");
  socket.on("data", (chunk: string) => {
    request += chunk;
    if (!request.includes("\n")) return;
    socket.removeAllListeners("data");
    let command: ServiceControlCommand;
    try {
      command = ServiceControlRequestSchema.parse(JSON.parse(request)).command;
    } catch {
      socket.end();
      return;
    }
    if (command === "stop") {
      socket.once("finish", () => setImmediate(stop));
    }
    socket.end(`${JSON.stringify(status())}\n`);
  });
}

async function listen(server: Server, address: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(address, () => {
      server.off("error", reject);
      resolve();
    });
  });
}

function isWindowsPipe(address: string): boolean {
  return address.startsWith("\\\\.\\pipe\\");
}
