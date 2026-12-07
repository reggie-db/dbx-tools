import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultBrandContext, parseBrandContext } from "@dbx-tools/shared-core";
import { defaultEmailBrand, emailBrandFromContext } from "@dbx-tools/shared-email-template";
import { renderEmailHtml, renderEmailText } from "../src/email-html.ts";

describe("email brand", () => {
  it("derives accent, font, and name from a brand context", () => {
    const b = emailBrandFromContext(defaultBrandContext);
    assert.equal(b.accent, defaultBrandContext.colors.primary);
    assert.equal(b.fontFamily, defaultBrandContext.typography.sans);
    assert.equal(b.name, defaultBrandContext.name);
  });

  it("embeds the default logo as an email-safe PNG data URL", () => {
    assert.match(defaultEmailBrand.logoUrl!, /^data:image\/png;base64,/);
  });

  it("keeps an http(s) or data URL logo", () => {
    const ctx = parseBrandContext({
      assets: { logo: { light: "https://ex.com/l.svg", dark: "https://ex.com/d.svg" } },
    });
    assert.equal(emailBrandFromContext(ctx).logoUrl, "https://ex.com/d.svg");
    assert.equal(emailBrandFromContext(ctx).headerBackground, ctx.colors.primary);
  });

  it("does not add a tagline when the brand omits one", async () => {
    const brand = emailBrandFromContext(parseBrandContext());
    assert.equal(brand.tagline, undefined);
    assert.doesNotMatch(
      await renderEmailHtml({ subject: "S", body: "b", brand }),
      /Practical tools/,
    );
  });
});

describe("renderEmailHtml branding", () => {
  it("uses the repository brand by default", async () => {
    const html = await renderEmailHtml({ subject: "S", body: "b" });
    assert.ok(html.includes(defaultEmailBrand.accent));
    assert.ok(html.includes("DM Sans"));
    assert.ok(html.includes(defaultEmailBrand.name!));
  });

  it("renders an <img> when the brand supplies a URL logo", async () => {
    const b = { ...defaultEmailBrand, logoUrl: "https://ex.com/logo.svg" };
    assert.ok((await renderEmailHtml({ subject: "S", body: "b", brand: b })).includes("<img"));
  });

  it("renders a verified primary font with native React Email font declarations", async () => {
    const brand = emailBrandFromContext(
      parseBrandContext({
        typography: {
          sans: '"Brand Sans", Arial, sans-serif',
          webFont: {
            family: "Brand Sans",
            url: "https://assets.example.com/brand.woff2",
            format: "woff2",
          },
        },
      }),
    );
    const html = await renderEmailHtml({ subject: "Status", body: "All clear.", brand });
    assert.match(html, /<head>[\s\S]*@font-face[\s\S]*<\/head>/);
    assert.match(html, /font-family:\s*'Brand Sans'/);
    assert.match(
      html,
      /src: url\(https:\/\/assets\.example\.com\/brand\.woff2\) format\('woff2'\)/,
    );
    assert.match(html, /mso-font-alt:\s*'Arial'/);
    assert.doesNotMatch(
      await renderEmailHtml({ subject: "Status", body: "All clear." }),
      /@font-face/,
    );
  });

  it("renders a matching plain-text alternative", async () => {
    const text = await renderEmailText({
      subject: "Status",
      heading: "Status",
      body: "## Resolved\nAll clear.",
    });
    assert.match(text, /Status/i);
    assert.match(text, /Resolved/i);
    assert.match(text, /All clear\./);
  });

  it("keeps the transport subject in the body and the brand name in the header", async () => {
    const html = await renderEmailHtml({
      subject: "Weekly digest",
      body: "Your pipelines finished cleanly.",
    });
    assert.match(html, /Weekly digest\s*<\/h1>/);
    assert.match(
      html,
      new RegExp(`<h1[^>]*style="[^"]*color:${defaultBrandContext.colors.foreground}`),
    );
    assert.equal(html.match(/Weekly digest\s*<\/h1>/g)?.length, 1);
    const bodyStart = html.indexOf("padding:38px 38px 28px");
    assert.ok(html.search(/Weekly digest\s*<\/h1>/) > bodyStart);
    assert.match(html.slice(0, bodyStart), /dbx tools\s*<\/p>/);
    assert.ok(html.includes("Your pipelines finished cleanly."));
  });

  it("uses the explicit heading instead of a notification-specific subject", async () => {
    const html = await renderEmailHtml({
      subject: "123456 is your verification code",
      heading: "Your verification code",
      body: "Enter 123456.",
    });
    assert.match(html, /Your verification code\s*<\/h1>/);
    assert.doesNotMatch(html, /123456 is your verification code\s*<\/h1>/);
  });

  it("keeps the brand name visible with or without an image, without inventing a body title", async () => {
    for (const logoUrl of ["https://example.com/logo.png", ""]) {
      const html = await renderEmailHtml({
        body: "All clear.",
        brand: { accent: "#BF2919", fontFamily: "Arial", name: "Acme", logoUrl },
      });
      assert.match(html, /Acme\s*<\/p>/);
      assert.doesNotMatch(html, /<h1\b/);
    }
  });
});

/**
 * A one-time-code email is parsed by MACHINES, not just read, so the text
 * alternative's line layout is functional. These pin the contract that makes
 * autofill work: the code on the line IMMEDIATELY after the prompt in the text
 * part, while the HTML part keeps the branded template.
 */
describe("explicit plain-text alternative", () => {
  const code = "123456";
  const prompt = "Your verification code is:";
  const options = {
    subject: "Your verification code",
    body: [prompt, "", `## ${code}`, "", "This code expires in 10 minutes."].join("\n"),
  };

  it("puts the code two blank lines below the prompt when GENERATED from the tree", async () => {
    // Not a bug in the template - a styled heading's margin becomes newlines.
    // Documented here because it is exactly why a caller supplies `text`.
    const text = await renderEmailText(options);
    assert.match(text, new RegExp(`${prompt}\\n\\n\\n${code}`));
  });

  it("keeps the code as visible styled text in the HTML part", async () => {
    const html = await renderEmailHtml(options);
    assert.match(html, new RegExp(`<h2[^>]*>\\s*${code}`), "prominent in an inbox");
    assert.ok(html.includes(defaultEmailBrand.name!), "still fully branded");
  });
});
