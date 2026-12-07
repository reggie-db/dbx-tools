import { Button, cn } from "@databricks/appkit-ui/react";
import {
  EmailCard,
  emailBrandFromContext,
  resolveEmailBrand,
  type EmailBrand,
} from "@dbx-tools/shared-email-template";
import { CheckIcon, MailIcon, PaperclipIcon, XIcon } from "lucide-react";
import type { ReactNode } from "react";

import { attachmentNames, joinAddresses, type EmailDraft } from "./fields.ts";
import { useBrand } from "../../branding/react/brand.tsx";

// Presentational pieces for an outbound email awaiting a human Approve /
// Deny: a mail-client chrome (sender, recipients, subject, attachments)
// around the shared React Email card, plus an approval card wrapping it.
// State and the resolve transport belong to the caller; these components
// only render and report intent. The editable counterpart is
// `EmailComposeView` in `./email-compose`; both share `./fields` and
// `./email-body`.

/** Props for {@link EmailPreview}. */
export interface EmailPreviewProps {
  email: EmailDraft;
  /** Optional email-only brand. Defaults to the active `BrandProvider` context. */
  brand?: EmailBrand;
}

/** Initials for the sender avatar when no icon or logo is available. */
function senderInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
}

/** Props for one compact email envelope or body field. */
export interface EmailFieldRowProps {
  /** Visible field label. */
  label: string;
  /** Field content. */
  children: ReactNode;
  /** Class applied to the row. */
  className?: string;
  /** Class applied to the field content. */
  valueClassName?: string;
}

/** Compact labeled email field used by previews and approval surfaces. */
export const EmailFieldRow = ({
  label,
  children,
  className,
  valueClassName,
}: EmailFieldRowProps) => (
  <div className={cn("flex min-w-0 gap-2 text-xs text-muted-foreground", className)}>
    <span className="w-14 shrink-0 font-medium text-foreground/70">{label}</span>
    <div className={cn("min-w-0 flex-1 truncate", valueClassName)}>{children}</div>
  </div>
);

/**
 * Render an email draft the way a mail client shows a received message: sender
 * identity, recipients, subject, and attachment chips in chrome around the
 * same branded React Email card used for delivery. Envelope fields stay out of
 * the delivered HTML — they are transport metadata, not body content.
 */
export const EmailPreview = ({ email, brand }: EmailPreviewProps) => {
  const { context } = useBrand();
  const theme = resolveEmailBrand(brand ?? emailBrandFromContext(context));
  const to = joinAddresses(email.to);
  const cc = joinAddresses(email.cc);
  const bcc = joinAddresses(email.bcc);
  const subject = email.subject?.trim() || "Message";
  const files = email.attachments?.map((att) => att.filename).filter(Boolean) ?? [];
  const attachmentSummary = attachmentNames(email.attachments);

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <div className="space-y-3 border-b border-border bg-background px-4 py-3">
        <div className="flex items-start gap-3">
          <div
            className="flex size-10 shrink-0 items-center justify-center text-xs font-semibold"
            style={{
              backgroundColor: theme.logoUrl ? undefined : theme.headerBackground,
              color: theme.onAccent,
            }}
          >
            {theme.logoUrl ? (
              <img
                src={theme.logoUrl}
                alt={`${theme.name} icon`}
                className="size-8 object-contain"
              />
            ) : (
              <span aria-hidden>{senderInitials(theme.name)}</span>
            )}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-baseline justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-foreground">{theme.name}</p>
                {theme.website ? (
                  <p className="truncate text-xs text-muted-foreground">{theme.website}</p>
                ) : null}
              </div>
              <time className="shrink-0 text-xs text-muted-foreground">Just now</time>
            </div>
            {to ? <EmailFieldRow label="To">{to}</EmailFieldRow> : null}
            {cc ? <EmailFieldRow label="Cc">{cc}</EmailFieldRow> : null}
            {bcc ? <EmailFieldRow label="Bcc">{bcc}</EmailFieldRow> : null}
            <p className="pt-1 text-sm font-medium leading-snug text-foreground">{subject}</p>
          </div>
        </div>
        {files.length > 0 ? (
          <ul className="flex flex-wrap gap-1.5" aria-label={`Attachments: ${attachmentSummary}`}>
            {files.map((filename) => (
              <li
                key={filename}
                className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-1 text-xs text-foreground"
              >
                <PaperclipIcon className="size-3 shrink-0 text-muted-foreground" />
                <span className="truncate">{filename}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <div className="p-3 sm:p-4" style={{ backgroundColor: theme.background }}>
        <div
          className="overflow-hidden rounded-xl border"
          style={{ borderColor: theme.border, backgroundColor: theme.surface }}
        >
          <EmailCard subject={subject} body={email.body || ""} brand={theme} framed={false} />
        </div>
      </div>
    </div>
  );
};

/** Props for {@link EmailApprovalCard}. */
export interface EmailApprovalCardProps {
  email: EmailDraft;
  /** Called when the user approves the send. */
  onApprove?: () => void | Promise<void>;
  /** Called when the user denies the send. */
  onDeny?: () => void | Promise<void>;
  /** Disable both actions while a decision is in flight. */
  pending?: boolean;
  /** Disable both actions regardless of pending state. */
  disabled?: boolean;
  /** Header label. Defaults to "Approval needed: send email". */
  title?: string;
}

/**
 * A drop-in approval card for the `send_email` tool: the email preview
 * plus Approve / Deny actions. Wire `onApprove` / `onDeny` to whatever
 * resumes the suspended tool call (e.g. the AI-SDK `addToolResult`).
 */
export const EmailApprovalCard = ({
  email,
  onApprove,
  onDeny,
  pending,
  disabled,
  title = "Approval needed: send email",
}: EmailApprovalCardProps) => {
  const blocked = Boolean(disabled) || Boolean(pending);
  return (
    <div className="not-prose my-2 rounded-md border border-warning/40 bg-warning/5 p-3">
      <div className="mb-2 flex items-center gap-2 text-xs font-medium text-warning">
        <MailIcon className="size-3.5" />
        <span>{title}</span>
      </div>
      <EmailPreview email={email} />
      <div className="mt-3 flex items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="default"
          disabled={blocked || !onApprove}
          onClick={() => onApprove?.()}
        >
          <CheckIcon className="size-3" />
          Approve
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={blocked || !onDeny}
          onClick={() => onDeny?.()}
        >
          <XIcon className="size-3" />
          Deny
        </Button>
      </div>
    </div>
  );
};
