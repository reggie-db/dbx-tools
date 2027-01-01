/** Start a server through the real host, then let this script end on its own. */
import { existsSync } from "node:fs";

import { localModelHost } from "../../src/ollama-host.ts";

const [executable, pidFile] = process.argv.slice(2);
localModelHost().startServer(executable!, { ...process.env, PID_FILE: pidFile });
while (!existsSync(pidFile!)) await new Promise((resolve) => setTimeout(resolve, 20));
