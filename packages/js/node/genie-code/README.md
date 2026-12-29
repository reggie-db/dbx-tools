# @dbx-tools/genie-code

Run Genie Code with a profile-specific home and a local Databricks model gateway.
The package installs the pinned Genie Code release, writes its configuration, and
supervises the gateway and the native client together.

## Run it from the CLI

The [dbx CLI](../../cli/dbx-tools) installs this package on first use:

```sh
dbx genie --profile MY-PROFILE --model-tier fast
```

## Run it from a launcher

`runGenieCode` starts two executables that the calling package ships: one that
serves the model gateway and one that calls `runGenieCodeChild()`. Pass both paths
explicitly:

```ts
import { GenieCodeOptionsSchema, runGenieCode } from "@dbx-tools/genie-code";

await runGenieCode(
  { options: GenieCodeOptionsSchema.parse({ profile: "MY-PROFILE" }), genieArgs: ["--search"] },
  { gatewayBin: "/opt/app/bin/model-gateway", runnerBin: "/opt/app/bin/genie-runner" },
);
```

The runner waits for the authenticated gateway health check before it starts the
client. When either process exits, the supervisor stops the other one.

## Where configuration lives

Each Databricks profile has its own home under `~/.dbx-tools/genie/profiles`, and
its base configuration persists between runs. The model provider settings and
bearer token go into a private per-run overlay file that is removed on exit.
