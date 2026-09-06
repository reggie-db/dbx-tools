# dbx-tools-json

Cross-language JSON parsing and value types for Rust packages that publish
Node and Python bindings through UniFFI.

## Key features

- Preserves null, boolean, integer, unsigned integer, floating-point, string,
  array, and object values through one Rust-owned `JsonValue` enum.
- Parses valid JSON with leading or trailing JSON whitespace.
- Returns `None` instead of throwing for blank or malformed input.
- Provides raw-text predicates for each JSON value category.
- Provides an object-only parser for callers that need an indexable map.

```rust
use dbx_tools_json::{is_json_object, parse_json, JsonValue};

let value = parse_json(r#" {"active": true} "#.to_owned());
assert!(matches!(value, Some(JsonValue::Object { .. })));
assert!(is_json_object(r#" {"active": true} "#.to_owned()));
```

## Public API

- `parse_json` parses any JSON value.
- `parse_json_object` accepts only a top-level object.
- `is_json_object`, `is_json_array`, `is_json_string`, `is_json_number`,
  `is_json_boolean`, and `is_json_null` classify raw JSON text.
- `parse_json_bytes` is the Rust-only path for callers that already hold UTF-8
  bytes.

For browser-safe TypeScript parsing without a native library, use
[`@dbx-tools/shared-core`](../../js/shared/core) and its `json.parse` or
`json.parseRecord` helpers.
