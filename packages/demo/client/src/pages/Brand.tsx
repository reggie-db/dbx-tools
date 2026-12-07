import { usePluginClientConfig } from "@databricks/appkit-ui/react";
import { defaultBrandContext, type BrandContext } from "@dbx-tools/shared-core";
import { emailBrandFromContext } from "@dbx-tools/shared-email-template";
import {
  GENERATOR_PLUGIN_NAME,
  GeneratorPluginClient,
  type GeneratorClientConfig,
} from "@dbx-tools/shared-generator";
import { useBrand } from "@dbx-tools/ui/branding/react";
import { EmailPreview } from "@dbx-tools/ui/email/react";
import { BrandPicker, type BrandPreset } from "@dbx-tools/ui/react";
import { useMemo } from "react";
import { BrandGenerator } from "./brand-generator.tsx";

const SITE_PRESETS: readonly BrandPreset[] = [
  {
    id: "dbx-tools",
    label: "dbx tools",
    description: "Navy with green accent",
    context: defaultBrandContext,
  },
  {
    id: "lakehouse",
    label: "Lakehouse",
    description: "Cool blue data palette",
    context: {
      colors: {
        primary: "#2563EB",
        primaryHover: "#1D4ED8",
        accent: "#06B6D4",
        foreground: "#172554",
        background: "#F8FAFC",
        surface: "#EFF6FF",
        muted: "#64748B",
        border: "#BFDBFE",
      },
    },
  },
  {
    id: "midnight",
    label: "Midnight",
    description: "Dark indigo operations theme",
    context: {
      colors: {
        primary: "#8B5CF6",
        primaryHover: "#7C3AED",
        accent: "#22D3EE",
        foreground: "#E2E8F0",
        background: "#0F172A",
        surface: "#1E293B",
        muted: "#94A3B8",
        border: "#334155",
      },
    },
  },
];

const digestEmail = {
  to: ["data-platform@databricks.com"],
  subject: "Your weekly workspace digest",
  body: `## Production is healthy

Your team completed **1,284 successful runs** this week with a 99.7% success rate.

| Workflow | Status | Median duration |
| --- | --- | ---: |
| Customer 360 refresh | Healthy | 8m 42s |
| Feature pipeline | Healthy | 3m 18s |
| Executive metrics | Review | 12m 05s |

### Recommended next steps

- Review the two retries on **Executive metrics**.
- Promote the validated feature table to production.
- Archive seven unused development endpoints.

[Open the operations dashboard](https://example.com/operations)`,
};

interface BrandPageProps {
  value: BrandContext;
  onChange: (value: BrandContext) => void;
}

function BrandEmailPreview() {
  const { context, resolveAsset } = useBrand();
  const icon = context.assets.icon;
  const siteEmailBrand = emailBrandFromContext(context, {
    light: resolveAsset(icon.light),
    ...(icon.dark ? { dark: resolveAsset(icon.dark) } : {}),
    ...(icon.onPrimary ? { onPrimary: icon.onPrimary } : {}),
  });
  return (
    <section className="max-w-3xl space-y-3" aria-label="Example email">
      <h3 className="text-sm font-semibold">Example email</h3>
      <EmailPreview email={digestEmail} brand={siteEmailBrand} />
    </section>
  );
}

const BrandPage = ({ value, onChange }: BrandPageProps) => {
  const generatorConfig = usePluginClientConfig<GeneratorClientConfig>(GENERATOR_PLUGIN_NAME);
  const generatorClient = useMemo(
    () => new GeneratorPluginClient(generatorConfig),
    [generatorConfig.basePath],
  );
  return (
    <div className="brand-page min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain bg-background">
      <div className="mx-auto max-w-6xl space-y-6 px-4 pb-6 md:px-6">
        <BrandGenerator
          client={generatorClient}
          activeBrand={value}
          onApply={onChange}
          editor={<BrandPicker value={value} onChange={onChange} presets={SITE_PRESETS} />}
        >
          <BrandEmailPreview />
        </BrandGenerator>
      </div>
    </div>
  );
};

export default BrandPage;
