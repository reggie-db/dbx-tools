/** Run one `ensure` against the parent test's HTTP fake and print the result. */
import { createLocalModels } from "../../src/local-models.ts";
import { fakeOllama } from "../fake-ollama.ts";

const [listen, model] = process.argv.slice(2);
const server = `http://${listen}`;
const { host } = fakeOllama({ runtime: true });
const models = createLocalModels(
  { listen },
  {
    ...host,
    // The parent owns the server state; only the registry stays in memory here.
    fetch: ((input, init) =>
      String(input).startsWith(server)
        ? fetch(input, init)
        : host.fetch(input, init)) as typeof fetch,
    startServer: () => {
      const started = fetch(`${server}/__start`);
      return {
        stop: async () => {
          await started;
        },
      };
    },
  },
);
const result = await models.ensure(model!);
process.stdout.write(
  JSON.stringify(result.status === "ready" ? result.installed : { status: result.status }),
);
if (result.status === "ready") result.release();
