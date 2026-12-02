# @dbx-tools/email

Add approval-gated email drafting and delivery to an AppKit or Mastra backend.

## Quick start

```ts
import { emailTool } from "@dbx-tools/email";
import { agents } from "@dbx-tools/appkit-mastra";

const support = agents.createAgent({
  instructions: "Draft the reply and request approval before sending it.",
  tools: () => ({ send_email: emailTool() }),
});
```

The package supports SMTP delivery in production and an HTML outbox for local
development. Sender policy and approval fail closed.

## Configure delivery

Register `email()` with the AppKit server and provide SMTP settings or use the
default local outbox. Mastra approval requires durable storage so suspended
tool calls can resume safely.

The [email guide](../../../../docs/email.md) covers AppKit registration, sender
policy, attachments, templates, approvals, SMTP, outbox operation, and cleanup.

## Reference

- [Generated API reference](https://docs.dbx.tools/api/email/)
- [Browser-safe email contracts](../../shared/email)
- [React Email template](../../shared/email-template)
