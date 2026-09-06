# dbx-tools-json

Python bindings for the Rust-owned JSON value and parser shared across
`dbx-tools` UniFFI packages.

## Key features

- Preserves every JSON category through the generated `JsonValue` variants.
- Parses valid JSON with leading or trailing JSON whitespace.
- Returns `None` instead of throwing for blank or malformed input.
- Classifies raw JSON text with shared Rust behavior.
- Shares the exact value contract used by the Rust and Node packages.

```python
from dbx_tools.json import JsonValue, is_json_object, parse_json

value = parse_json(' {"active": true} ')

if isinstance(value, JsonValue.OBJECT):
    active = value.values["active"]

assert is_json_object(' {"active": true} ')
```

## Exports

The package root exports `JsonValue`, `parse_json`, `parse_json_object`,
`is_json_object`, `is_json_array`, `is_json_string`, `is_json_number`,
`is_json_boolean`, and `is_json_null`.

See the [Rust](../../rs/json) and [Node](../../js/node/json) packages.
