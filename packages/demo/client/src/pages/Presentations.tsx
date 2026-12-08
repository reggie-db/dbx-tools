import {
  Alert,
  AlertDescription,
  Button,
  usePluginClientConfig,
} from "@databricks/appkit-ui/react";
import { PresentationRevisionSchema } from "@dbx-tools/shared-presentation";
import { DownloadIcon, ExternalLinkIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import {
  DBX_TOOLS_PRESENTATION_HTML_URL,
  DBX_TOOLS_PRESENTATION_ID,
  DBX_TOOLS_PRESENTATION_PDF_URL,
  PRESENTATION_DEMO_PLUGIN_NAME,
  PresentationDemoClientConfigSchema,
  presentationDocumentUrl,
} from "../../../shared/presentation-demo.ts";

export default function Presentations() {
  const config = PresentationDemoClientConfigSchema.parse(
    usePluginClientConfig<unknown>(PRESENTATION_DEMO_PLUGIN_NAME),
  );
  const [searchParams] = useSearchParams();
  const requestedId = searchParams.get("id") ?? DBX_TOOLS_PRESENTATION_ID;
  const [title, setTitle] = useState("Presentation");
  const [loadError, setLoadError] = useState<string>();

  useEffect(() => {
    const controller = new AbortController();
    setLoadError(undefined);
    fetch(presentationDocumentUrl(requestedId, config.basePath), {
      signal: controller.signal,
      credentials: "include",
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Presentation load failed with ${response.status}.`);
        return PresentationRevisionSchema.parse(await response.json());
      })
      .then((revision) => setTitle(revision.document.deck.title))
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setLoadError(error instanceof Error ? error.message : "Presentation load failed.");
        }
      });
    return () => controller.abort();
  }, [config.basePath, requestedId]);

  return (
    <main className="flex h-full min-h-0 flex-col gap-3 p-3">
      <div className="flex min-w-0 items-center gap-2">
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h1>
        <Button asChild variant="outline">
          <a href={DBX_TOOLS_PRESENTATION_HTML_URL} target="_blank" rel="noreferrer">
            <ExternalLinkIcon className="size-4" />
            Open
          </a>
        </Button>
        <Button asChild>
          <a href={DBX_TOOLS_PRESENTATION_PDF_URL} download>
            <DownloadIcon className="size-4" />
            Export PDF
          </a>
        </Button>
      </div>
      {loadError ? (
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
      ) : null}
      <iframe
        title={title}
        src={DBX_TOOLS_PRESENTATION_HTML_URL}
        className="min-h-0 flex-1 rounded-md border border-border bg-background"
      />
    </main>
  );
}
