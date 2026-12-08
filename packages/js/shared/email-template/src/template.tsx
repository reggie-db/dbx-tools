/**
 * Universal React Email presentation for dbx-tools email flows.
 *
 * The document component renders on the server through `@react-email/render`;
 * the body component is reused directly by browser approval and compose views.
 * Both default to the repository brand while accepting a consumer override.
 *
 * @module
 */
import {
  type BrandContext,
  BrandTypographySchema,
  defaultBrandContext,
} from "@dbx-tools/shared-core";
import {
  Body,
  Column,
  Container,
  Font,
  Head,
  Heading,
  Hr,
  Html,
  Img,
  Link,
  Markdown,
  Preview,
  Row,
  Section,
  Text,
} from "@react-email/components";
import * as React from "react";
import { z } from "zod";
import { dbxToolsEmailAssetDataUrls } from "./generated/assets.ts";

export const EmailBrandSchema = z
  .object({
    accent: z.string().describe("Body link color and default header-band background."),
    onAccent: z
      .string()
      .optional()
      .describe("Header text color. Defaults to white; artwork retains its original colors."),
    fontFamily: z.string().describe("Body font stack used to render email content."),
    webFont: BrandTypographySchema.unwrap().shape.webFont,
    monoFontFamily: z
      .string()
      .optional()
      .describe("Monospace font stack for inline code and code blocks."),
    name: z
      .string()
      .optional()
      .describe("Product display name used for the header text and logo alternative text."),
    logoUrl: z
      .string()
      .optional()
      .describe(
        "Logo image for the header band. SMTP delivery embeds supported data or HTTP(S) images as PNGs.",
      ),
    logoBackground: z
      .string()
      .optional()
      .describe(
        "Optional backing color used only when the logo cannot sit directly on the header.",
      ),
    headerBackground: z
      .string()
      .optional()
      .describe(
        "Header-band surface, independent of link color; neutral when only light-surface artwork exists.",
      ),
    background: z.string().optional().describe("Inbox canvas color."),
    surface: z.string().optional().describe("Message-card color."),
    foreground: z.string().optional().describe("Primary text color."),
    muted: z.string().optional().describe("Secondary text color."),
    border: z.string().optional().describe("Border and divider color."),
    tagline: z.string().optional().describe("Footer product line."),
    website: z.string().optional().describe("Footer website URL."),
  })
  .describe("Email-safe brand values used by the React Email template.");

export type EmailBrand = z.infer<typeof EmailBrandSchema>;

/** Complete values after applying the dbx-tools default brand. */
export type ResolvedEmailBrand = Required<
  Pick<
    EmailBrand,
    | "accent"
    | "onAccent"
    | "fontFamily"
    | "monoFontFamily"
    | "name"
    | "headerBackground"
    | "background"
    | "surface"
    | "foreground"
    | "muted"
    | "border"
  >
> &
  Pick<EmailBrand, "logoUrl" | "logoBackground" | "tagline" | "website" | "webFont">;

function isRenderableImageUrl(value: string | undefined): value is string {
  return typeof value === "string" && /^(?:https?:|data:|cid:)/i.test(value);
}

/** Project a portable brand context, optionally with resolved artwork variants, into email-safe values. */
export const emailBrandFromContext = (
  context: BrandContext,
  artwork: BrandContext["assets"]["logo"] = context.assets.logo,
): EmailBrand => {
  const darkArtwork = artwork.dark;
  const logo = darkArtwork ?? artwork.light;
  const primaryTreatment = artwork.onPrimary;
  const usesPrimaryHeader = darkArtwork !== undefined || primaryTreatment !== undefined;
  return {
    accent: context.colors.primary,
    headerBackground: usesPrimaryHeader ? context.colors.primary : context.colors.background,
    onAccent: usesPrimaryHeader ? "#ffffff" : context.colors.foreground,
    fontFamily: context.typography.sans,
    ...(context.typography.webFont ? { webFont: context.typography.webFont } : {}),
    monoFontFamily: context.typography.mono,
    name: context.name,
    background: context.colors.surface,
    surface: context.colors.background,
    foreground: context.colors.foreground,
    muted: context.colors.muted,
    border: context.colors.border,
    ...(context.tagline ? { tagline: context.tagline } : {}),
    website: context.links.website,
    ...(isRenderableImageUrl(logo) ? { logoUrl: logo } : {}),
    ...(primaryTreatment === "backed" ? { logoBackground: context.colors.background } : {}),
  };
};

/** The repository brand used by every email unless explicitly overridden. */
export const defaultEmailBrand: EmailBrand = {
  ...emailBrandFromContext(defaultBrandContext),
  logoUrl: dbxToolsEmailAssetDataUrls.logo,
};

/** Merge a partial consumer brand over the repository default. */
export const resolveEmailBrand = (input?: EmailBrand): ResolvedEmailBrand => {
  const merged = { ...defaultEmailBrand, ...input };
  const tagline = input === undefined ? defaultEmailBrand.tagline : input.tagline;
  return {
    accent: merged.accent,
    onAccent: merged.onAccent ?? "#ffffff",
    fontFamily: merged.fontFamily,
    ...(merged.webFont ? { webFont: merged.webFont } : {}),
    monoFontFamily: merged.monoFontFamily ?? defaultBrandContext.typography.mono,
    name: merged.name ?? defaultBrandContext.name,
    headerBackground: input?.headerBackground ?? merged.accent,
    background: merged.background ?? defaultBrandContext.colors.surface,
    surface: merged.surface ?? defaultBrandContext.colors.background,
    foreground: merged.foreground ?? defaultBrandContext.colors.foreground,
    muted: merged.muted ?? defaultBrandContext.colors.muted,
    border: merged.border ?? defaultBrandContext.colors.border,
    ...(tagline ? { tagline } : {}),
    ...(merged.logoUrl ? { logoUrl: merged.logoUrl } : {}),
    ...(merged.logoBackground ? { logoBackground: merged.logoBackground } : {}),
    ...(merged.website ? { website: merged.website } : {}),
  };
};

/** Normalize indentation in authored content without constraining its structure. */
export const normalizeEmailMarkdown = (value: string): string => {
  const lines = value.replace(/\r\n?/g, "\n").split("\n");
  while (lines[0]?.trim() === "") lines.shift();
  while (lines.at(-1)?.trim() === "") lines.pop();
  const nonBlank = lines.filter((line) => line.trim().length > 0);
  const indent = nonBlank.reduce((minimum, line) => {
    const width = line.match(/^\s*/)?.[0].length ?? 0;
    return Math.min(minimum, width);
  }, Number.POSITIVE_INFINITY);
  if (!Number.isFinite(indent) || indent === 0) return lines.join("\n");
  return lines.map((line) => line.slice(Math.min(indent, line.length))).join("\n");
};

/** Props for the reusable message-body component. */
export interface EmailBodyProps {
  body: string;
  brand?: EmailBrand;
}

/** Render rich message content with email-client-safe inline styles. */
export const EmailBody = ({ body, brand: brandInput }: EmailBodyProps) => {
  const theme = resolveEmailBrand(brandInput);
  return (
    <Markdown
      markdownContainerStyles={{
        color: theme.foreground,
        fontFamily: theme.fontFamily,
        fontSize: "15px",
        lineHeight: "1.65",
      }}
      markdownCustomStyles={{
        h1: { color: theme.foreground, fontSize: "30px", lineHeight: "1.2", margin: "0 0 20px" },
        h2: { color: theme.foreground, fontSize: "23px", lineHeight: "1.3", margin: "28px 0 12px" },
        h3: { color: theme.foreground, fontSize: "18px", lineHeight: "1.4", margin: "24px 0 10px" },
        p: { margin: "0 0 16px" },
        link: { color: theme.accent, fontWeight: 600, textDecoration: "underline" },
        blockQuote: {
          backgroundColor: theme.background,
          borderLeft: `4px solid ${theme.accent}`,
          borderRadius: "0 10px 10px 0",
          color: theme.foreground,
          margin: "20px 0",
          padding: "14px 18px",
        },
        codeInline: {
          backgroundColor: theme.background,
          borderRadius: "5px",
          color: theme.foreground,
          fontFamily: theme.monoFontFamily,
          fontSize: "13px",
          padding: "2px 5px",
        },
        codeBlock: {
          backgroundColor: theme.foreground,
          borderRadius: "10px",
          color: theme.surface,
          fontFamily: theme.monoFontFamily,
          fontSize: "13px",
          lineHeight: "1.55",
          margin: "20px 0",
          padding: "16px",
        },
        hr: { borderColor: theme.border, margin: "28px 0" },
        image: { borderRadius: "10px", height: "auto", maxWidth: "100%" },
        li: { margin: "6px 0" },
        table: { borderCollapse: "collapse", margin: "20px 0", width: "100%" },
        th: {
          backgroundColor: theme.background,
          border: `1px solid ${theme.border}`,
          padding: "9px 12px",
          textAlign: "left",
        },
        td: {
          border: `1px solid ${theme.border}`,
          padding: "9px 12px",
          textAlign: "left",
        },
      }}
    >
      {normalizeEmailMarkdown(body)}
    </Markdown>
  );
};

/** Props for the complete React Email document. */
export interface EmailDocumentProps extends EmailBodyProps {
  subject?: string;
  /**
   * Visible heading inside the email body. Defaults to the transport subject.
   * Pass a shorter heading when the subject carries notification-specific
   * details, such as a one-time code.
   */
  heading?: string;
  /**
   * Optional envelope rows rendered above the body (From / To / Cc / …). Kept for
   * local outbox previews that deliberately show the wire envelope; delivered
   * SMTP mail and browser approval/compose previews leave this unset — those
   * surfaces put recipients and attachments in client chrome instead.
   */
  headers?: ReadonlyArray<readonly [string, string]>;
  footer?: string;
  /**
   * Draw the card's own frame: rounded corners, border, drop shadow, and the
   * 620px reading width. Delivered mail keeps it, because the card floats on the
   * client's page background and the frame is what separates the two.
   *
   * Turn it off when the card already sits inside a surface that frames it - a
   * browser preview's reading pane - so the two frames do not nest into a rounded
   * card inside a rounded card.
   */
  framed?: boolean;
  /**
   * Preheader text: the snippet a client shows next to the subject in a list, and
   * - the reason this is a prop - the text a mobile OS puts in the PUSH
   * NOTIFICATION body.
   *
   * Defaults to the subject. Set it when the notification should say something the
   * subject does not. One-time-code mail is the case that motivated it: iOS reads
   * an incoming notification's text to offer an autofill code (natively for Mail
   * and Messages, and since iOS 26 for any app's notification, Gmail included), so
   * a code that appears only in the BODY is never seen - the notification carries
   * the subject and this snippet, nothing more.
   */
  preview?: string;
}

function EnvelopeHeaders({
  headers,
  theme,
}: {
  headers: EmailDocumentProps["headers"];
  theme: ResolvedEmailBrand;
}) {
  if (!headers?.length) return null;
  return (
    <Section
      style={{
        backgroundColor: theme.background,
        borderRadius: "10px",
        margin: "0 0 24px",
        padding: "14px 16px",
      }}
    >
      {headers.map(([label, value]) => (
        <Row key={`${label}:${value}`}>
          <Column
            style={{
              color: theme.muted,
              fontSize: "12px",
              fontWeight: 700,
              padding: "3px 12px 3px 0",
              width: "70px",
            }}
          >
            {label}
          </Column>
          <Column style={{ color: theme.foreground, fontSize: "13px", padding: "3px 0" }}>
            {value}
          </Column>
        </Row>
      ))}
    </Section>
  );
}

/** Branded message card shared by the full document and browser previews. */
export const EmailCard = ({
  body,
  heading,
  headers,
  subject,
  footer,
  framed = true,
  brand: brandInput,
}: EmailDocumentProps) => {
  const theme = resolveEmailBrand(brandInput);
  const visibleHeading = heading ?? subject;
  return (
    <Container
      style={{
        backgroundColor: theme.surface,
        fontFamily: theme.fontFamily,
        margin: "0 auto",
        ...(framed
          ? {
              border: `1px solid ${theme.border}`,
              borderRadius: "16px",
              boxShadow: "0 8px 30px rgba(27,49,57,0.08)",
              maxWidth: "620px",
            }
          : { maxWidth: "100%" }),
      }}
    >
      <Section
        style={{
          backgroundColor: theme.headerBackground,
          // The corners are set on the band itself rather than clipped by the
          // container: React Email renders the container as a <table>, which
          // `overflow: hidden` does not reliably clip, so the band needs its own
          // rounded corners to stay inside the container edge.
          ...(framed ? { borderRadius: "15px 15px 0 0" } : {}),
        }}
      >
        <Row>
          <Column style={{ padding: "26px 36px" }}>
            <Row>
              {theme.logoUrl ? (
                <Column style={{ paddingRight: "16px", verticalAlign: "middle", width: "1%" }}>
                  <Img
                    src={theme.logoUrl}
                    alt={theme.name}
                    height="34"
                    style={{
                      ...(theme.logoBackground
                        ? {
                            backgroundColor: theme.logoBackground,
                            borderRadius: "10px",
                            padding: "8px",
                          }
                        : {}),
                      display: "block",
                      height: "34px",
                      minWidth: "34px",
                      maxWidth: "none",
                      width: "auto",
                    }}
                  />
                </Column>
              ) : null}
              <Column style={{ verticalAlign: "middle" }}>
                <Text
                  style={{
                    color: theme.onAccent,
                    fontSize: "20px",
                    fontWeight: 800,
                    letterSpacing: "-0.3px",
                    lineHeight: "1.2",
                    margin: 0,
                    overflowWrap: "anywhere",
                  }}
                >
                  {theme.name}
                </Text>
              </Column>
            </Row>
          </Column>
        </Row>
      </Section>
      <Section>
        <Row>
          <Column style={{ padding: "38px 38px 28px" }}>
            {visibleHeading ? (
              <Heading
                style={{
                  color: theme.foreground,
                  fontSize: "28px",
                  letterSpacing: "-0.5px",
                  lineHeight: "1.2",
                  margin: "0 0 24px",
                  overflowWrap: "anywhere",
                }}
              >
                {visibleHeading}
              </Heading>
            ) : null}
            <EnvelopeHeaders headers={headers} theme={theme} />
            <EmailBody body={body} brand={theme} />
          </Column>
        </Row>
      </Section>
      <Hr style={{ borderColor: theme.border, margin: 0 }} />
      <Section>
        <Row>
          <Column style={{ padding: "24px 38px 30px" }}>
            <Text
              style={{
                color: theme.muted,
                fontSize: "12px",
                lineHeight: "1.55",
                margin: 0,
              }}
            >
              {footer ?? theme.tagline}{" "}
              {theme.website ? (
                <Link
                  href={theme.website}
                  style={{
                    color: theme.accent,
                    textDecoration: "none",
                  }}
                >
                  {theme.name}
                </Link>
              ) : null}
            </Text>
          </Column>
        </Row>
      </Section>
    </Container>
  );
};

/** Complete responsive, branded React Email document. */
export const EmailDocument = (props: EmailDocumentProps) => {
  const theme = resolveEmailBrand(props.brand);
  const pageStyle: React.CSSProperties = {
    backgroundColor: theme.background,
    fontFamily: theme.fontFamily,
    margin: 0,
    padding: "28px 12px",
  };
  return (
    <Html lang="en">
      <Head>
        {theme.webFont ? (
          <Font
            fontFamily={theme.webFont.family}
            fallbackFontFamily="Arial"
            webFont={{ url: theme.webFont.url, format: theme.webFont.format }}
          />
        ) : null}
      </Head>
      <Preview>{props.preview ?? props.subject ?? "Message"}</Preview>
      <Body style={pageStyle}>
        <EmailCard {...props} />
      </Body>
    </Html>
  );
};
