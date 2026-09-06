import json
import sys
from typing import cast

from dbx_tools.json import JsonValue, parse_json

# Exercises the generated JSON binding from the command line.

value = parse_json(sys.argv[1] if len(sys.argv) > 1 else '{"active":true}')

if not isinstance(value, JsonValue.OBJECT):
    raise TypeError("Expected a JSON object")

active = value.values.get("active")
if isinstance(active, JsonValue.BOOLEAN) and active.value:
    boolean_value = cast(JsonValue.BOOLEAN, active).value

boolean_value = cast(JsonValue.BOOLEAN, active).value
print(json.dumps({"active": boolean_value, "keys": sorted(value.values)}))
