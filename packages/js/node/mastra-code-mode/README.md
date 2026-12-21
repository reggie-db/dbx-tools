# @dbx-tools/mastra-code-mode

Resolve a Mastra Code Mode transport for the running JavaScript runtime and
build Code Mode over a tool set within a bounded instruction budget. Use it
when an agent should run TypeScript that orchestrates many tools without
loading AppKit.

## Quick start

```ts
import { createBudgetedCodeMode, resolveCodeModeTransport } from "@dbx-tools/mastra-code-mode";

const resolved = await resolveCodeModeTransport("auto");
const codeMode = createBudgetedCodeMode(tools, resolved?.transport, { timeout: 30_000 });
if (codeMode) {
  agent.tools[codeMode.tool.id] = codeMode.tool;
  agent.instructions.push(codeMode.instructions);
}
```

## Choose a transport

`resolveCodeModeTransport(name)` accepts `auto`, `isolated-vm`, or `quickjs`.

- `quickjs` runs on Bun and Node.js 20.19 or later. Install `@mastra/quickjs`.
- `isolated-vm` needs a supported Linux Node.js started with
  `--no-node-snapshot`. Install `@mastra/isolated-vm`.
- `auto` tries `isolated-vm`, then `quickjs`, and resolves to `undefined` when
  neither can run, so Code Mode stays optional.

An explicit provider that cannot run throws `CodeModeTransportError` with the
failure category and an install command.

## Bound the instructions

Generated `external_*` declarations are part of the model's instructions.
`createBudgetedCodeMode` keeps these tools direct-only so they never appear in
generated code:

- tools without an `execute` function;
- approval-gated tools, so human approval cannot be bypassed through code;
- tools matched by `exclude`, such as streaming tools;
- a tool whose declaration exceeds the per-tool budget;
- tools beyond the total budget.

The result lists `included` and `directOnly` names and returns `undefined` when
no tool is eligible. The defaults are 120,000 characters in total and 24,000
per tool.

## Reference

The [source](src/budget.ts) documents each option.
