/**
 * SMTP configuration for the email plugin: the typed
 * {@link EmailPluginConfig} (the plugin's slice of AppKit config), the
 * JSON Schema the manifest publishes for it, and {@link resolveEmailConfig}
 * which layers that config over environment defaults into the concrete
 * {@link ResolvedEmailConfig} the runtime needs.
 *
 * Two modes fall out of the resolution. When SMTP credentials (host +
 * user + password) are all present it resolves to `mode: "smtp"` and
 * mail is sent for real. When they are absent and `EMAIL_OUTBOX_MODE`
 * is explicitly enabled it resolves to `mode: "file"` (an "outbox")
 * and each message is written to disk as HTML instead of sent. Any
 * partial SMTP configuration or a send attempt with no credentials and
 * no outbox opt-in throws.
 *
 * Precedence per field: explicit plugin config wins, then the matching
 * environment variable. Env names are unprefixed because the app talks
 * to a single SMTP server (e.g. SMTP2GO): `SMTP_HOST`, `SMTP_PORT`,
 * `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, plus `EMAIL_DOMAIN` for
 * the derived sender's domain, `EMAIL_FROM` for an explicit override,
 * `EMAIL_SYSTEM_FROM` for the do-not-reply address system mail sends from,
 * `EMAIL_SENDER_POLICY` for the sender restriction mode, and
 * `EMAIL_OUTBOX_DIR` for the outbox directory.
 *
 * @module
 */
import { resolve } from "node:path";
import { ConfigurationError, ValidationError, type BasePluginConfig } from "@databricks/appkit";
import { configUtils } from "@dbx-tools/core";
import { optional, tcpPortSchema } from "@dbx-tools/shared-core";
import { defaultEmailBrand, EmailBrandSchema } from "@dbx-tools/shared-email-template";
import type { JSONSchema7 } from "json-schema";
import { z } from "zod";
import { isSenderAllowed, parseAllowedSenders, systemSenderAddress } from "./sender.ts";

/** SMTP submission port used when none is configured. */
export const DEFAULT_SMTP_PORT = 587;

/** SMTP port that implies a TLS-on-connect socket rather than STARTTLS. */
export const IMPLICIT_TLS_SMTP_PORT = 465;

export const SenderPolicySchema = z
  .enum(["allowlist", "unrestricted"])
  .describe(
    'How senders are restricted when allowedSenders is empty (EMAIL_SENDER_POLICY). "allowlist" defaults to the configured sender source; "unrestricted" accepts any From address.',
  );

export type SenderPolicy = z.infer<typeof SenderPolicySchema>;

export const SmtpConfigSchema = z
  .object({
    host: z
      .string()
      .optional()
      .describe("SMTP server hostname (SMTP_HOST).")
      .meta({ env: "SMTP_HOST" }),
    port: z
      .number()
      .pipe(tcpPortSchema)
      .default(DEFAULT_SMTP_PORT)
      .describe("SMTP server port (SMTP_PORT).")
      .meta({ env: "SMTP_PORT" }),
    secure: z
      .boolean()
      .optional()
      .describe(
        `TLS-on-connect socket (SMTP_SECURE). Defaults to port === ${IMPLICIT_TLS_SMTP_PORT}.`,
      )
      .meta({ env: "SMTP_SECURE" }),
    user: z
      .string()
      .optional()
      .describe("SMTP auth username (SMTP_USER).")
      .meta({ env: "SMTP_USER" }),
    password: z
      .string()
      .optional()
      .describe("SMTP auth password or API key (SMTP_PASSWORD).")
      .meta({ env: "SMTP_PASSWORD" }),
  })
  .describe(
    "SMTP connection and credentials. Unset values fall back to SMTP_* environment variables.",
  );

export type SmtpConfig = z.input<typeof SmtpConfigSchema>;

/** Options read only from explicit plugin configuration. */
const NO_ENV = { env: [] as string[] };

/** Environment-only switches that are not plugin options. */
const EmailEnvironmentSchema = z
  .object({
    outboxMode: z
      .boolean()
      .default(false)
      .describe("Explicitly enable local file delivery when SMTP is absent.")
      .meta({ env: "EMAIL_OUTBOX_MODE" }),
  })
  .describe("Email environment switches.");

export const EmailPluginOptionsSchema = z
  .object({
    smtp: SmtpConfigSchema.optional()
      .describe(
        "SMTP connection and credentials. Omit only when EMAIL_OUTBOX_MODE explicitly enables local file delivery.",
      )
      .meta(NO_ENV),
    domain: z
      .string()
      .optional()
      .describe(
        "Domain for derived sender addresses (<user-local-part>@<domain>). Falls back to EMAIL_DOMAIN. SMTP requires domain, from, or systemFrom; outbox delivery can use the caller's email.",
      )
      .meta({ env: "EMAIL_DOMAIN" }),
    from: z
      .string()
      .optional()
      .describe(
        "Optional explicit From address, used instead of deriving the caller's address. Falls back to EMAIL_FROM.",
      )
      .meta({ env: "EMAIL_FROM" }),
    systemFrom: z
      .string()
      .optional()
      .describe(
        "From address for system mail without an on-behalf-of user. Falls back to EMAIL_SYSTEM_FROM, then no-reply@<domain>, then from.",
      )
      .meta({ env: "EMAIL_SYSTEM_FROM" }),
    outDir: z
      .string()
      .optional()
      .describe(
        "Directory for opted-in file delivery when SMTP is absent. Falls back to EMAIL_OUTBOX_DIR, then <cwd>/tmp.",
      )
      .meta({ env: "EMAIL_OUTBOX_DIR" }),
    allowedSenders: z
      .union([z.string(), z.array(z.string())])
      .optional()
      .describe(
        'Permitted From patterns: exact addresses, domain wildcards ("*@domain.com" or "domain.com"), or "*". Accepts an array or a comma/whitespace-separated string. Falls back to EMAIL_ALLOWED_SENDERS. Empty values defer to senderPolicy.',
      )
      .meta({ env: "EMAIL_ALLOWED_SENDERS" }),
    senderPolicy: z
      .preprocess(
        (value) => (typeof value === "string" ? value.trim().toLowerCase() : value),
        SenderPolicySchema,
      )
      .default("allowlist")
      .describe(
        "Sender restriction policy when allowedSenders is empty. Falls back to EMAIL_SENDER_POLICY.",
      )
      .meta({ env: "EMAIL_SENDER_POLICY" }),
    brand: EmailBrandSchema.optional()
      .describe(
        "Brand styling applied to every rendered message. Omit to use the dbx-tools brand; emailBrandFromContext projects a shared BrandContext.",
      )
      .meta(NO_ENV),
  })
  .describe("Serialized SMTP, sender-policy, outbox, and branding options for email delivery.");

export type EmailPluginOptions = z.input<typeof EmailPluginOptionsSchema>;

/** AppKit runtime configuration combined with the serialized email options. */
export type EmailPluginConfig = BasePluginConfig & EmailPluginOptions;

/** Sender configuration after environment resolution and allow-list normalization. */
export type ResolvedSender = Pick<EmailPluginOptions, "domain" | "from" | "systemFrom"> &
  Required<Pick<EmailPluginOptions, "brand" | "senderPolicy">> & {
    allowedSenders: Extract<NonNullable<EmailPluginOptions["allowedSenders"]>, string[]>;
  };

/** Resolved config for real SMTP delivery. */
export interface ResolvedSmtpConfig
  extends ResolvedSender, Required<Pick<SmtpConfig, "host" | "port" | "secure">> {
  mode: "smtp";
  auth: {
    user: NonNullable<SmtpConfig["user"]>;
    pass: NonNullable<SmtpConfig["password"]>;
  };
}

/** Resolved config for the file/outbox fallback (no SMTP credentials). */
export interface ResolvedFileConfig
  extends ResolvedSender, Required<Pick<EmailPluginOptions, "outDir">> {
  mode: "file";
}

/** Concrete, validated config the runtime dispatches through. */
export type ResolvedEmailConfig = ResolvedSmtpConfig | ResolvedFileConfig;

/** Input JSON Schema published on the manifest's `config.schema`. */
export const EMAIL_CONFIG_SCHEMA = z.toJSONSchema(EmailPluginOptionsSchema, {
  target: "draft-07",
  io: "input",
}) as JSONSchema7;

/**
 * Effective allow-list for an `"allowlist"` policy with no explicit patterns:
 * the sender source itself, so a configured domain or fixed address is the
 * boundary rather than "anything goes". Yields nothing when neither is set,
 * which only happens in outbox mode (where the sender falls back to the
 * on-behalf-of user's own address and cannot be enumerated up front).
 */
function impliedSenderPatterns(
  sender: Pick<ResolvedSender, "domain" | "from" | "systemFrom">,
): string[] {
  const patterns: string[] = [];
  if (sender.from) patterns.push(sender.from.trim().toLowerCase());
  if (sender.domain) patterns.push(`*@${sender.domain.trim().toLowerCase()}`);
  // The system sender too, when the patterns above do not already cover it: it
  // is an address this app SENDS from, so a list derived from the sender source
  // has to permit it, or the very policy meant to describe the app's own senders
  // denies its sign-in mail. Usually redundant (`*@domain` already matches
  // `no-reply@domain`) - it matters for a `systemFrom` on another domain.
  const system = systemSenderAddress(sender)?.toLowerCase();
  if (system && !isSenderAllowed(system, patterns)) patterns.push(system);
  return patterns;
}

const SMTP_REQUIRED_FIELDS = ["SMTP_HOST", "SMTP_USER", "SMTP_PASSWORD"] as const;

/** List env keys for SMTP fields that are unset in the resolved credential set. */
function missingSmtpFields(
  host: string | undefined,
  user: string | undefined,
  pass: string | undefined,
): string[] {
  const values = [host, user, pass] as const;
  return SMTP_REQUIRED_FIELDS.filter((_, index) => !values[index]);
}

/**
 * Resolve plugin config over environment defaults.
 *
 * When SMTP host + user + password are all present, returns `mode:
 * "smtp"` for real delivery (and throws if no sender source - domain,
 * from, or systemFrom - is configured, since SMTP can't derive one from
 * nothing; `domain` alone is the intended minimum).
 * When all three are absent and `EMAIL_OUTBOX_MODE` is enabled, returns
 * `mode: "file"` so the runtime writes messages to the outbox directory
 * for local testing; in that mode a sender source is optional (the
 * outbox falls back to the OBO user's own address). Partial SMTP
 * configuration or a send with no credentials and no outbox opt-in
 * throws.
 *
 * The sender allow-list is resolved here too: under the default
 * `"allowlist"` policy an empty list is filled in from the sender source,
 * so a deployment that only sets `EMAIL_DOMAIN` still rejects a `From` on
 * any other domain. See {@link SenderPolicy}.
 */
export function resolveEmailConfig(config: EmailPluginConfig = {}): ResolvedEmailConfig {
  const parsed = configUtils.resolveOpts(EmailPluginOptionsSchema, config, configUtils.ENV_ONLY);
  // Resolve from the caller's SMTP input, not the parsed copy: parsing fills
  // the port default, which would otherwise hide SMTP_PORT.
  const smtp = configUtils.resolveOpts(SmtpConfigSchema, config.smtp, configUtils.ENV_ONLY);
  const { host, user, password: pass } = smtp;
  const { domain, from, systemFrom, senderPolicy } = parsed;
  const configuredSenders = parseAllowedSenders(parsed.allowedSenders);
  const allowedSenders =
    configuredSenders.length > 0 || senderPolicy === "unrestricted"
      ? configuredSenders
      : impliedSenderPatterns({ domain, from, systemFrom });
  const sender: ResolvedSender = {
    ...optional("domain", domain),
    ...optional("from", from),
    ...optional("systemFrom", systemFrom),
    allowedSenders,
    senderPolicy,
    brand: parsed.brand ?? defaultEmailBrand,
  };

  const hasAllSmtp = Boolean(host && user && pass);
  const hasAnySmtp = Boolean(host || user || pass);

  if (hasAnySmtp && !hasAllSmtp) {
    throw ValidationError.missingEnvVars(missingSmtpFields(host, user, pass));
  }

  if (hasAllSmtp) {
    if (!domain && !from && !systemFrom) {
      throw ConfigurationError.resourceNotFound(
        "Email sender source",
        "Set EMAIL_DOMAIN to derive <user-local-part>@<domain> (and no-reply@<domain> for system mail), or EMAIL_FROM for a fixed address.",
      );
    }
    return {
      mode: "smtp",
      host: host!,
      port: smtp.port,
      secure: smtp.secure ?? smtp.port === IMPLICIT_TLS_SMTP_PORT,
      auth: { user: user!, pass: pass! },
      ...sender,
    };
  }

  if (!configUtils.resolveOpts(EmailEnvironmentSchema, null, configUtils.ENV_ONLY).outboxMode) {
    throw ConfigurationError.invalidConnection(
      "SMTP",
      `Set ${SMTP_REQUIRED_FIELDS.join(", ")}, or EMAIL_OUTBOX_MODE=1 to write messages to a local outbox instead.`,
    );
  }

  return {
    mode: "file",
    outDir: resolve(parsed.outDir ?? resolve(process.cwd(), "tmp")),
    ...sender,
  };
}
