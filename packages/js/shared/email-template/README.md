# @dbx-tools/shared-email-template

Render the same React Email presentation in server-delivered messages and
browser previews. The package owns the branded document, card, body, and brand
mapping without depending on Databricks AppKit, SMTP, or DOM APIs.

## Quick start

Render the same branded document in SMTP delivery and browser previews:

```tsx
import { EmailDocument } from "@dbx-tools/shared-email-template";

<EmailDocument subject="Incident update" body="## Resolved\nAll systems are healthy." />;
```

The exported components cover:

- Responsive React Email document with email-safe inline styling.
- Reusable message-body component for approval and compose previews.
- dbx-tools branding applied by default through `BrandContext`.
- Consumer brand overrides without coupling templates to AppKit or SMTP.
- Rich content rendered consistently in the inbox and browser.

## Runtime boundary

This package provides presentation only:

- [@dbx-tools/email](../../node/email) renders `EmailDocument` for SMTP and
  local outbox delivery.
- [@dbx-tools/ui/email](../../ui/appkit) uses `EmailBody` and `EmailCard` for
  approval, compose, and preview surfaces.
- [@dbx-tools/shared-email](../email) owns email wire schemas without taking a
  React dependency.

The package doesn't send messages, approve delivery, access AppKit request
identity, or require browser DOM APIs.

## Configure the template

```tsx
import { EmailDocument } from "@dbx-tools/shared-email-template";

<EmailDocument subject="Incident update" body="## Resolved\nAll systems are healthy." />;
```

Node runtimes should pass this component to `@react-email/render`.
`@dbx-tools/email` does that automatically for SMTP and local outbox delivery.

The header displays the logo followed by the brand name. The email title stays
in the body. `heading` defaults to the MIME subject. Pass a shorter heading when the subject
carries notification-specific details. One-time-code mail uses this to keep the
code in notifications without repeating it inside the opened card:

```tsx
<EmailDocument
  subject="123456 is your verification code"
  heading="Your verification code"
  preview="Your verification code is: 123456"
  body={body}
/>
```

`preview` sets the preheader, which is the snippet a client shows beside the
subject and the body of the push notification a mobile mail app posts. It
defaults to the subject. Set it when the notification should say something the
subject does not:

```tsx
<EmailDocument
  subject="123456 is your verification code"
  preview="Your verification code is: 123456"
  body={body}
/>
```

Mobile one-time-code autofill can read the code from the notification's sender,
subject, and preheader. A code that appears only in the message body doesn't
reach the autofill heuristics.

## Reuse the body preview

```tsx
import { EmailBody } from "@dbx-tools/shared-email-template";

<EmailBody body={draft.body} />;
```

The body preview and complete document share typography and content styling. The
full document adds the branded header band, heading, and footer.
Envelope rows (`headers`) are opt-in for local outbox previews. Delivered SMTP
mail and browser approval chrome leave recipients and attachments outside the
HTML body.

Use `EmailCard` when a browser surface should show that complete presentation
without rendering an outer `<html>` or `<body>` element:

```tsx
import { EmailCard } from "@dbx-tools/shared-email-template";

<EmailCard subject={draft.subject} body={draft.body} />;
```

## Apply a brand

```ts
import { brandUtils } from "@dbx-tools/shared-core";
import { emailBrandFromContext } from "@dbx-tools/shared-email-template";

const emailBrand = emailBrandFromContext(brandUtils.defaultBrandContext);
```

Omitting `brand` uses the dbx-tools brand. A consumer may supply its own colors,
font, name, tagline, website, and fetchable logo URL. The footer renders a
tagline only when the supplied brand declares one.

The logo renders without an added background, padding, or border. To avoid
red-on-red artwork, `emailBrandFromContext` uses dark-surface artwork on the
primary header when available, otherwise light-surface artwork on the brand's
page background. `headerBackground` and `onAccent` can override the header
surface and text colors independently of the accent used for links.

### Web fonts

Font stacks carry through to previews and delivered messages. To load an actual
font file, provide a verified public HTTPS asset alongside the stack:

```ts
import { parseBrandContext } from "@dbx-tools/shared-core";
import { emailBrandFromContext } from "@dbx-tools/shared-email-template";

const brand = emailBrandFromContext(
  parseBrandContext({
    typography: {
      sans: '"Brand Sans", Arial, sans-serif',
      webFont: {
        family: "Brand Sans",
        url: "https://assets.example.com/fonts/brand-sans.woff2",
        format: "woff2",
      },
    },
  }),
);
```

`EmailDocument` includes the primary font through React Email's `Font` component.
Clients without web-font support use fallback fonts; Gmail and Outlook support
varies by client. The file remains remotely hosted, not an email attachment.
Only use font assets licensed for this delivery. Browser `BrandProvider`
loads the same optional asset through the browser's font API. Existing brands
without a verified font URL continue to use their configured font stacks.
Generated brands retain a font asset only when its exact URL appears in fetched
source content; model-suggested font URLs without that evidence are omitted.

## Package exports

- `.`: `EmailDocument`, `EmailCard`, `EmailBody`, brand types/defaults, and
  content normalization.

Pair this package with [@dbx-tools/shared-email](../email) for wire schemas,
[@dbx-tools/email](../../node/email) for delivery, and
[@dbx-tools/ui/email](../../ui/appkit) for approval and compose UI.
