import json
import sys

from dbx_tools.auth import canonical_scopes, credential_key, unverified_jwt_claims
from dbx_tools.json import JsonValue

value = unverified_jwt_claims(
    ".".join(
        (
            "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
            "eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ",
            "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c",
        )
    ),
).get("scope")
if isinstance(value, JsonValue.BOOLEAN):
    boolean_value = value.value
else:
    print("No scope found")
scopes = canonical_scopes(sys.argv[1:])
print(
    json.dumps(
        {
            "provider": "example",
            "profile": None,
            "scopes": scopes,
            "credentialKey": credential_key("example", None, scopes),
        }
    )
)
