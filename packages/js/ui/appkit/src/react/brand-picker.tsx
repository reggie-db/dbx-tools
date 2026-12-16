import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Label,
  cn,
} from "@databricks/appkit-ui/react";
import {
  type BrandContextInput,
  type BrandContext,
  defaultBrandContext,
  parseBrandContext,
  BrandContextSchema,
  deepEqual,
} from "@dbx-tools/shared-core";
import { useEffect, useMemo, useState } from "react";

import { ColorField, FormSection, TextField } from "./form-fields.tsx";
import { useBrand } from "../branding/react/brand.tsx";

const COLOR_FIELDS = [
  ["primary", "Primary"],
  ["primaryHover", "Primary hover"],
  ["accent", "Accent"],
  ["foreground", "Foreground"],
  ["background", "Background"],
  ["surface", "Surface"],
  ["muted", "Muted"],
  ["border", "Border"],
] as const;

type BrandColorKey = (typeof COLOR_FIELDS)[number][0];

/** One complete brand option shown above the editable fields. */
export interface BrandPreset {
  id: string;
  label: string;
  description?: string;
  context: BrandContextInput;
}

/** Props for {@link BrandPicker}. */
export interface BrandPickerProps {
  /** Current brand. Defaults to the nearest `BrandProvider` context. */
  value?: BrandContextInput;
  /** Receives each valid edited or selected brand context. */
  onChange: (value: BrandContext) => void;
  /** Optional complete brand choices rendered as quick-select buttons. */
  presets?: readonly BrandPreset[];
  /** Value restored by Reset. Defaults to the dbx-tools brand. */
  resetValue?: BrandContextInput;
  /** Show editable icon, logo, and favicon references. */
  showAssets?: boolean;
  className?: string;
}

/**
 * Edit a portable `BrandContext` with AppKit-native controls.
 *
 * The picker keeps incomplete text locally while emitting only schema-valid
 * contexts, so controlled hosts can apply changes directly to a
 * `BrandProvider` without guarding every keystroke.
 */
export function BrandPicker({
  value,
  onChange,
  presets = [],
  resetValue = defaultBrandContext,
  showAssets = true,
  className,
}: BrandPickerProps) {
  const { context: inherited } = useBrand();
  const current = useMemo(() => parseBrandContext(value ?? inherited), [inherited, value]);
  const reset = useMemo(() => parseBrandContext(resetValue), [resetValue]);
  const resolvedPresets = useMemo(
    () =>
      presets.map((preset) => ({
        ...preset,
        context: parseBrandContext(preset.context),
      })),
    [presets],
  );
  const [draft, setDraft] = useState(current);

  useEffect(() => setDraft(current), [current]);

  const update = (next: BrandContext) => {
    setDraft(next);
    const parsed = BrandContextSchema.safeParse(next);
    if (parsed.success) onChange(parsed.data);
  };

  const updateIdentity = (field: "name" | "shortName" | "tagline", next: string) =>
    update({ ...draft, [field]: next });

  const updateColor = (field: BrandColorKey, next: string) =>
    update({ ...draft, colors: { ...draft.colors, [field]: next } });

  // A hand-entered reference has no source evidence, so the edited group's
  // availability record is dropped instead of being attributed to the new value.
  const updateAsset = (group: "icon" | "logo", mode: "light" | "dark", next: string) => {
    const { availability: _availability, ...asset } = draft.assets[group];
    update({
      ...draft,
      assets: {
        ...draft.assets,
        [group]: { ...asset, [mode]: next || undefined },
      },
    });
  };

  return (
    <Card className={cn("overflow-hidden", className)}>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <CardTitle>Brand picker</CardTitle>
            <CardDescription>
              Update identity, AppKit color tokens, document metadata, and email presentation.
            </CardDescription>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setDraft(reset);
              onChange(reset);
            }}
          >
            Reset
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        {resolvedPresets.length ? (
          <section className="space-y-2" aria-label="Brand presets">
            <Label>Presets</Label>
            <div className="grid gap-2 sm:grid-cols-3">
              {resolvedPresets.map((preset) => {
                const active = deepEqual(current, preset.context);
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    variant={active ? "default" : "outline"}
                    className="h-auto justify-start px-3 py-2 text-left"
                    onClick={() => {
                      setDraft(preset.context);
                      onChange(preset.context);
                    }}
                  >
                    <span>
                      <span className="block text-sm font-medium">{preset.label}</span>
                      {preset.description ? (
                        <span className="block text-xs font-normal opacity-75">
                          {preset.description}
                        </span>
                      ) : null}
                    </span>
                  </Button>
                );
              })}
            </div>
          </section>
        ) : null}

        <FormSection
          separated
          title="Identity"
          description="Used by navigation, metadata, and email."
        >
          <TextField
            label="Name"
            value={draft.name}
            onChange={(next) => updateIdentity("name", next)}
          />
          <TextField
            label="Short name"
            value={draft.shortName}
            onChange={(next) => updateIdentity("shortName", next)}
          />
          <TextField
            wide
            label="Tagline"
            value={draft.tagline ?? ""}
            onChange={(next) => updateIdentity("tagline", next)}
          />
        </FormSection>

        <FormSection
          separated
          title="Color system"
          description="Valid hex values are emitted immediately to the active brand provider."
        >
          {COLOR_FIELDS.map(([field, label]) => (
            <ColorField
              key={field}
              label={label}
              value={draft.colors[field]}
              fallback={current.colors[field]}
              onChange={(next) => updateColor(field, next)}
            />
          ))}
        </FormSection>

        <FormSection separated title="Typography" label="Typography">
          <TextField
            verbatim
            label="Text font"
            value={draft.typography.sans}
            onChange={(next) =>
              update({ ...draft, typography: { ...draft.typography, sans: next } })
            }
          />
          <TextField
            verbatim
            label="Code font"
            value={draft.typography.mono}
            onChange={(next) =>
              update({ ...draft, typography: { ...draft.typography, mono: next } })
            }
          />
        </FormSection>

        {showAssets ? (
          <FormSection
            separated
            title="Assets"
            description="Package paths, data URLs, and hosted URLs are supported."
          >
            {(["icon", "logo"] as const).flatMap((group) =>
              (["light", "dark"] as const).map((mode) => (
                <TextField
                  key={`${group}-${mode}`}
                  verbatim
                  label={`${group === "icon" ? "Icon" : "Logo"} \u00b7 ${mode}`}
                  value={draft.assets[group][mode] ?? ""}
                  onChange={(next) => updateAsset(group, mode, next)}
                />
              )),
            )}
            <TextField
              wide
              verbatim
              label="Favicon"
              value={draft.assets.favicon}
              onChange={(next) => update({ ...draft, assets: { ...draft.assets, favicon: next } })}
            />
          </FormSection>
        ) : null}
      </CardContent>
    </Card>
  );
}
