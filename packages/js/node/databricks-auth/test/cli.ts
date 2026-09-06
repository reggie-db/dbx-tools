import { unverifiedJwtClaimValue } from "@dbx-tools/auth";
import { createPersistentAuth, DatabricksAuthOptions } from "../index.ts";

const auth = await createPersistentAuth(DatabricksAuthOptions.create({ profile: process.argv[2] }));
console.log(JSON.stringify(auth.status()));
const token = await auth.token();
console.log(
  JSON.stringify({ tokenType: token.tokenType, expiry: token.expiry, scopes: token.scopes }),
);


unverifiedJwtClaimValue(
  [
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9",
    "eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ",
    "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssww5c",
  ].join("."),
  "scope",
);