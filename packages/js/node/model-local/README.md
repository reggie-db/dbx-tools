# @dbx-tools/model-local

Make a local [Ollama](https://ollama.com) model ready to call, installing only
what is missing: Ollama, a running server, or the model. It works for any Ollama
model, including chat and embedding models.

## Get a model

```ts
import { ensureLocalModel } from "@dbx-tools/model-local";

const result = await ensureLocalModel("qwen3.5:4b");
if (result.status === "ready") {
  const response = await fetch(`${result.openaiBaseUrl}/chat/completions`, {
    method: "POST",
    body: JSON.stringify({
      model: result.model,
      messages: [{ role: "user", content: "Summarize this ticket: ..." }],
    }),
  });
  console.log(await response.json());
  result.release();
}
```

Calling `ensureLocalModel` permits downloads. Each step is reused before
anything is fetched:

1. A server already answering at the configured address.
2. `ollama` on `PATH`, version 0.40.0 or later.
3. A copy this package installed under `~/.dbx-tools/ollama`.
4. A pinned Ollama release, verified against its SHA-256 digest.

A downloaded model is used as is. Runtime install, server start and model pulls
are locked across processes, so concurrent callers share one of each.

The result is one of:

| Status        | Meaning                                                                                                               |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| `ready`       | `model`, `baseUrl`, `openaiBaseUrl`, what this call installed, and `release()`.                                       |
| `external`    | Your `available` check passed. Ollama was not touched.                                                                |
| `unavailable` | `reason` is `declined`, `runtime_missing` or `model_missing`, with the explanations in `reasons`. Nothing was pulled. |

A failed download or pull throws.

## Decide when to download

```ts
import { checks, ensureLocalModel, type ModelCheck } from "@dbx-tools/model-local";
import { predicate } from "@dbx-tools/shared-core";

declare function hasMyOwnEndpoint(): Promise<boolean>;
declare function isOnAcPower(): Promise<boolean>;

const onPower: ModelCheck = async ({ reject }) => (await isOnAcPower()) || reject("on battery");
const bigMachine: ModelCheck = async ({ hardware }) =>
  (await hardware()).ramBytes >= 32 * 1024 ** 3;

const result = await ensureLocalModel({
  model: ["qwen3.5:9b", "qwen3.5:4b"],
  available: () => hasMyOwnEndpoint(),
  when: predicate.createAsync(onPower).and(bigMachine),
  defaultChecks: [checks.notDatabricksApp, checks.enoughDisk(20 * 1000 ** 3), checks.fits],
});
console.log(result.status);
```

- `model` is one name or a preference list. The first downloaded model wins;
  otherwise the first that passes the checks.
- `available` runs first. When it returns true, nothing else happens.
- A check is any sync or async function. It receives the model name, lazy
  `hardware()`, `disk()`, `downloadBytes()` and `fit()` lookups, and
  `reject(reason)` to explain a refusal.
- `when` adds checks to `defaultChecks` and runs before them. Checks run only
  when something must be downloaded.
- `defaultChecks` replaces `checks.defaults`: `notDatabricksApp`,
  `enoughDisk()` and `fits`.
- Built-in checks compose with `.and()`, `.or()` and `.negate()`. Wrap your own
  in `predicate.createAsync` to do the same.
- `install: false` uses what already exists and downloads nothing.
- `install.dir` moves the managed copy. Calls that name it find it, as do later
  calls on the same connection.
- `onProgress` reports runtime and model downloads. `signal` cancels a pull.

`fits` compares a memory estimate from
[gguf-parser](https://github.com/gpustack/gguf-parser-go) with GPU memory,
unified memory on Apple silicon, or free system memory. The estimator is
downloaded the first time a fit is needed. When it cannot estimate a model, the
check passes and logs a warning.

## Require an installed Ollama

`checks.ollamaInstalled` passes when a server is running or an executable is
installed. Alone, it never installs Ollama but still pulls a missing model:

```ts
import { checks, ensureLocalModel } from "@dbx-tools/model-local";

await ensureLocalModel({ model: "qwen3.5:4b", when: checks.ollamaInstalled });
```

Use `.or()` to add a condition that applies only when Ollama would have to be
installed:

```ts
import { checks, ensureLocalModel } from "@dbx-tools/model-local";

await ensureLocalModel({
  model: "qwen3.5:4b",
  when: checks.ollamaInstalled.or(checks.enoughDisk(50 * 1000 ** 3)),
});
```

## Spin down

- Ollama unloads an idle model after `keepAlive`, 5 minutes by default. For a
  server started here, it replaces `OLLAMA_KEEP_ALIVE`.
- A server this process started stops after `idleTimeout` (10 minutes) with no
  unreleased result and no loaded model, and when the process exits.
- A server that was already running is never stopped.
- Leases are per process. The process that started a server can stop it while
  another process that reuses it is idle; its next call starts a new one.
- The server does not keep a script alive. A script that only calls
  `ensureLocalModel` exits normally and the server it started stops with it, so
  serving requests belongs in a long-lived process.

## Configure a connection

```ts
import { createLocalModels } from "@dbx-tools/model-local";

const models = createLocalModels({
  listen: "127.0.0.1:11500",
  keepAlive: "30s",
  idleTimeout: "2m",
});
console.log(await models.status());
console.log(await models.inspect("qwen3.5:4b"));
await models.unload();
await models.close();
```

Settings come from the call, then the environment and `.env`. `OLLAMA_HOST`,
`OLLAMA_MODELS` and `OLLAMA_CONTEXT_LENGTH` have their usual meaning. A host
that is not loopback is only connected to: nothing is installed, started or
pulled there. `0.0.0.0` listens on every interface, as it does for Ollama.

`inspectLocalModel`, `localStatus` and `unloadLocalModel` use one shared
connection configured from the environment.

## Command line

```bash
dbx model-local check qwen3.5:4b
dbx model-local ensure qwen3.5:4b all-minilm
dbx model-local serve qwen3.5:4b
```

`serve` keeps the server until interrupted. See the
[CLI reference](../../cli/dbx-tools/README.md) for every option.

## Limits

- The managed Linux install covers CPU and NVIDIA. For AMD GPUs, install Ollama
  with ROCm yourself; it is then reused.
- Release archives come from GitHub. Pass
  `install: { version, source: { url, sha256 } }` to use a mirror.
- The Linux and Windows archives are about 2 GB. They download and unpack in the
  system temporary directory, so set `TMPDIR` when that volume is small.
- Cloud models (`:cloud`) are refused because they do not run locally.
