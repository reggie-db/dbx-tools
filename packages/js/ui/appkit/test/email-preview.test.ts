import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseBrandContext } from "@dbx-tools/shared-core";
import { emailBrandFromContext } from "@dbx-tools/shared-email-template";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { EmailPreview } from "../src/email/react/email-approval-card.tsx";

describe("EmailPreview", () => {
  it("renders the configured brand image in the sender chrome and message card", () => {
    const logoUrl = "https://example.com/icon.png";
    const html = renderToStaticMarkup(
      createElement(EmailPreview, {
        email: {
          to: ["builder@example.com"],
          subject: "Workspace update",
          body: "All systems are healthy.",
        },
        brand: {
          accent: "#1B3139",
          fontFamily: "sans-serif",
          name: "dbx tools",
          logoUrl,
        },
      }),
    );

    assert.equal(html.match(new RegExp(`src="${logoUrl}"`, "g"))?.length, 2);
    assert.match(html, /alt="dbx tools icon"/);
    assert.match(html, /class="p-3 sm:p-4"/);
    assert.match(html, /<td[^>]*style="[^"]*padding:26px 36px/);
    assert.match(html, /<td[^>]*style="[^"]*padding:38px 38px 28px/);
  });

  it("puts a red mark on a neutral header without adding a badge around it", () => {
    const brand = emailBrandFromContext(
      parseBrandContext({
        colors: { primary: "#BF2919" },
        assets: { logo: { light: "https://example.com/red.svg" } },
      }),
    );
    const html = renderToStaticMarkup(
      createElement(EmailPreview, { email: { subject: "Status", body: "All clear." }, brand }),
    );
    assert.match(html, /<table[^>]*style="[^"]*background-color:#FFFFFF/);
    assert.doesNotMatch(html, /<img[^>]*style="[^"]*(?:background-color|border-radius|padding):/);
    assert.match(html, /<img[^>]*style="[^"]*min-width:34px;max-width:none;width:auto/);
    assert.doesNotMatch(html, /class="[^"]*size-10[^\"]*(?:border|rounded)/);
    const bodyStart = html.indexOf("padding:38px 38px 28px");
    assert.match(html.slice(0, bodyStart), /dbx tools<\/p>/);
    assert.match(html.slice(bodyStart), />Status<\/h1>/);
  });
});
