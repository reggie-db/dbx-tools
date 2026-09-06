# @dbx-tools/json

Node bindings for the Rust-owned JSON value and parser shared across
`dbx-tools` UniFFI packages.

## Key features

- Preserves every JSON category through the generated `JsonValue` tagged union.
- Parses valid JSON with leading or trailing JSON whitespace.
- Returns `undefined` instead of throwing for blank or malformed input.
- Classifies raw JSON text without calling `JSON.parse` in each consumer.
- Shares the exact value contract used by the Rust and Python packages.

```ts
import { isJsonObject, parseJson } from "@dbx-tools/json";

const value = parseJson(' {"active": true} ');
const object = isJsonObject(' {"active": true} ');
```

## When to use this package

Use this package when Node code exchanges JSON values with a Rust or Python
UniFFI package and needs one generated contract. For browser-safe TypeScript
parsing without a native library, use
[`@dbx-tools/shared-core`](../../shared/core) and its `json.parse` or
`json.parseRecord` helpers.

## Exports

The package root exports `JsonValue`, `parseJson`, `parseJsonObject`,
`isJsonObject`, `isJsonArray`, `isJsonString`, `isJsonNumber`,
`isJsonBoolean`, and `isJsonNull`.

See the [Rust](../../../rs/json) and [Python](../../../py/json) packages.
