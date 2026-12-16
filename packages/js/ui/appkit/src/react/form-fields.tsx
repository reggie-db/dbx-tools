/** Shared labeled form controls and sections for settings-style editors. */

import { Input, Label, Separator, cn } from "@databricks/appkit-ui/react";
import { type ReactNode, useId } from "react";

/** Props for {@link FormSection}. */
export interface FormSectionProps {
  /** Section heading. */
  title: ReactNode;
  /** One-line explanation under the heading. */
  description?: ReactNode;
  /** Accessible name when the heading alone is not enough. */
  label?: string;
  /** Draw a separator above the section. Defaults to false. */
  separated?: boolean;
  /** Controls in the section. */
  children: ReactNode;
  /** Class merged onto the control grid. */
  className?: string;
}

/** Titled group of fields laid out in a two-column grid on wide screens. */
export function FormSection({
  title,
  description,
  label,
  separated = false,
  children,
  className,
}: FormSectionProps) {
  return (
    <>
      {separated ? <Separator /> : null}
      <section className="space-y-3" aria-label={label}>
        <div>
          <h3 className="text-sm font-medium text-foreground">{title}</h3>
          {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
        </div>
        <div className={cn("grid gap-3 sm:grid-cols-2", className)}>{children}</div>
      </section>
    </>
  );
}

/** Props for {@link TextField}. */
export interface TextFieldProps {
  /** Visible label. */
  label: ReactNode;
  /** Current value. */
  value: string;
  /** Receive each edit. */
  onChange: (value: string) => void;
  /** Disable browser spell checking, for identifiers and CSS values. */
  verbatim?: boolean;
  /** Span both columns of a {@link FormSection}. */
  wide?: boolean;
  /** Class merged onto the field wrapper. */
  className?: string;
}

/** Labeled single-line text input. */
export function TextField({ label, value, onChange, verbatim, wide, className }: TextFieldProps) {
  const id = useId();
  return (
    <div className={cn("space-y-1.5", wide && "sm:col-span-2", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        spellCheck={verbatim ? false : undefined}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
    </div>
  );
}

/** Props for {@link ColorField}. */
export interface ColorFieldProps {
  /** Visible label. */
  label: string;
  /** Current hex value as typed. May be incomplete. */
  value: string;
  /** Hex value the swatch shows while `value` is not a complete color. */
  fallback: string;
  /** Receive each edit from the swatch or the text field. */
  onChange: (value: string) => void;
}

const HEX_COLOR = /^#(?:[\da-f]{3}|[\da-f]{6}|[\da-f]{8})$/i;

/** Whether a string is a complete 3, 6, or 8 digit hex color. */
export const isHexColor = (value: string): boolean => HEX_COLOR.test(value);

/** Color swatch paired with an editable hex field. */
export function ColorField({ label, value, fallback, onChange }: ColorFieldProps) {
  const id = useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex gap-2">
        <Input
          type="color"
          aria-label={`${label} color`}
          value={isHexColor(value) ? value : fallback}
          className="h-9 w-12 shrink-0 cursor-pointer p-1"
          onChange={(event) => onChange(event.currentTarget.value)}
        />
        <Input
          id={id}
          value={value}
          spellCheck={false}
          onChange={(event) => onChange(event.currentTarget.value)}
        />
      </div>
    </div>
  );
}
