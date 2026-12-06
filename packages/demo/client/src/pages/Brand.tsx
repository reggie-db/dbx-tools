import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  usePluginClientConfig,
} from "@databricks/appkit-ui/react";
import { defaultBrandContext, type BrandContext } from "@dbx-tools/shared-core";
import { emailBrandFromContext, type EmailBrand } from "@dbx-tools/shared-email-template";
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

const launchEmail = {
  to: ["builders@databricks.com"],
  cc: ["field-engineering@databricks.com"],
  subject: "Now available: governed agent workflows",
  body: `# Ship agents with confidence

The new release combines governed tools, durable memory, and human approval in one AppKit-ready workflow.

> Every external action remains reviewable before execution.

**Included in this release**

1. Streaming multi-thread conversations
2. Approval-gated email and external actions
3. Lakebase-backed memory and audit history
4. Brand-aware UI and outbound messages

Reply with your use case and we will help map the first production workflow.`,
  attachments: [{ filename: "agent-launch-guide.pdf", contentType: "application/pdf" }],
};

const campaignEmail = {
  to: ["community@example.com"],
  subject: "Northstar Sessions · New York",
  body: `# Build what moves the business

Join **Northstar Sessions** for an evening of practical architecture stories, live product demos, and small-group design reviews.

### Tuesday, September 15

**5:30 PM** · Doors and dinner  
**6:15 PM** · Production AI systems, unpacked  
**7:00 PM** · Builder labs and office hours

Seats are intentionally limited so every attendee leaves with an actionable plan.

[Reserve your seat](https://example.com/northstar)`,
};

const NORTHSTAR_ICON =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%236D28D9'/%3E%3Cpath d='M32 11l5.8 14.2L53 27l-11.5 9.8L45 52l-13-8-13 8 3.5-15.2L11 27l15.2-1.8L32 11z' fill='%23fff'/%3E%3C/svg%3E";

const campaignBrand = {
  accent: "#6D28D9",
  onAccent: "#FFFFFF",
  name: "Northstar Sessions",
  background: "#F5F3FF",
  surface: "#FFFFFF",
  foreground: "#2E1065",
  muted: "#6B5A86",
  border: "#DDD6FE",
  tagline: "Ideas for teams building what comes next.",
  website: "https://example.com/northstar",
  logoUrl: NORTHSTAR_ICON,
} satisfies Omit<EmailBrand, "fontFamily">;

interface BrandPageProps {
  value: BrandContext;
  onChange: (value: BrandContext) => void;
}

const BrandPage = ({ value, onChange }: BrandPageProps) => {
  const { context, resolveAsset } = useBrand();
  const generatorConfig = usePluginClientConfig<GeneratorClientConfig>(GENERATOR_PLUGIN_NAME);
  const generatorClient = useMemo(
    () => new GeneratorPluginClient(generatorConfig),
    [generatorConfig.basePath],
  );
  const siteEmailBrand = {
    ...emailBrandFromContext(context),
    logoUrl: resolveAsset(context.assets.icon.light),
  } satisfies EmailBrand;
  return (
    <div className="brand-page min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain bg-background">
      <div className="mx-auto max-w-6xl space-y-6 px-4 pb-6 md:px-6">
        <BrandGenerator
          client={generatorClient}
          activeBrand={value}
          onApply={onChange}
          editor={<BrandPicker value={value} onChange={onChange} presets={SITE_PRESETS} />}
        />

        <details open>
          <summary className="cursor-pointer text-sm font-medium">Email previews</summary>
          <div className="mt-5 space-y-6">
            <section className="space-y-4">
              <div>
                <h2 className="text-2xl font-semibold text-foreground">Rich email templates</h2>
                <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
                  The first two previews inherit the live site brand. The final campaign
                  deliberately uses a dedicated email-only identity.
                </p>
              </div>
              <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle>Operational digest</CardTitle>
                    <CardDescription>
                      Live site brand · received-mail chrome around the delivered card.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="rounded-2xl border border-border/70 bg-muted/30 p-2 sm:p-3">
                      <EmailPreview email={digestEmail} brand={siteEmailBrand} />
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Product launch</CardTitle>
                    <CardDescription>
                      Live site brand · announcement chrome with attachment chip.
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <div className="rounded-2xl border border-border/70 bg-muted/30 p-2 sm:p-3">
                      <EmailPreview email={launchEmail} brand={siteEmailBrand} />
                    </div>
                  </CardContent>
                </Card>

                <Card className="xl:col-span-2">
                  <CardHeader>
                    <CardTitle>Dedicated campaign brand</CardTitle>
                    <CardDescription>
                      Intentionally independent from the picker for a partner or event identity.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="mx-auto w-full min-w-0 max-w-3xl">
                    <div className="rounded-2xl border border-border/70 bg-muted/30 p-2 sm:p-3">
                      <EmailPreview
                        email={campaignEmail}
                        brand={{
                          ...campaignBrand,
                          fontFamily: siteEmailBrand.fontFamily,
                          monoFontFamily: siteEmailBrand.monoFontFamily,
                        }}
                      />
                    </div>
                  </CardContent>
                </Card>
              </div>
            </section>
          </div>
        </details>
      </div>
    </div>
  );
};

export default BrandPage;
