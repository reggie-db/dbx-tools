import { createServer } from "node:http";
import { SLIDES_CONNECTION_TOKEN_ENV, SLIDES_SERVICE_PATHS } from "@dbx-tools/shared-slides";

const args = process.argv.slice(2);
const endpointIndex = args.indexOf("--postgres-connection-endpoint");
const endpoint = endpointIndex < 0 ? undefined : args[endpointIndex + 1];
const port = Number(args[args.indexOf("--port") + 1]);
const mode = args[args.indexOf("--mode") + 1];
const basePath = args[args.indexOf("--base-path") + 1];
if (endpoint) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env[SLIDES_CONNECTION_TOKEN_ENV]}`,
      "x-fixture-args": JSON.stringify(args),
    },
  });
  await response.text();
}
if (mode === "exit") {
  console.error(process.env[SLIDES_CONNECTION_TOKEN_ENV]);
  process.exit(1);
}
const server = createServer((request, response) => {
  if (request.url === `${basePath}/fixture`) {
    response.setHeader("content-type", "application/json");
    response.end(
      JSON.stringify({ args, tokenPresent: SLIDES_CONNECTION_TOKEN_ENV in process.env }),
    );
    return;
  }
  response.statusCode = request.url === `${basePath}${SLIDES_SERVICE_PATHS.health}` ? 204 : 404;
  response.end();
});
server.listen(port, "127.0.0.1");
process.once("SIGTERM", () => server.close(() => process.exit(0)));
