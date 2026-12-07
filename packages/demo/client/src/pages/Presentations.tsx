import { Button, Input } from "@databricks/appkit-ui/react";
import {
  parsePresentationBrand,
  resolvePresentationBrand,
  type PresentationDocument,
} from "@dbx-tools/shared-presentation";
import { PresentationEditor } from "@dbx-tools/ui-presentation";
import { useMemo, useState } from "react";

const brands = {
  Databricks: parsePresentationBrand({
    name: "Databricks",
    colors: { primary: "#FF3621", accent: "#FF3621" },
    extensions: {
      presentation: {
        version: 1,
        canvas: { surface: "background", foreground: "foreground", rule: "border" },
        accentPanel: { surface: "accent", foreground: "background", rule: "accent" },
      },
    },
  }),
  Northstar: parsePresentationBrand({
    name: "Northstar",
    colors: { primary: "#123B5D", accent: "#1C7C7C", foreground: "#102A43" },
  }),
} as const;

const initialDocument: PresentationDocument = {
  deck: {
    schemaVersion: 1,
    id: "roadmap",
    title: "Data and AI roadmap",
    theme: "simple",
    sections: [{ id: "main", name: "Roadmap", slideIds: ["title", "architecture"] }],
    assets: {},
    revision: 0,
    createdAt: "2026-12-07T00:00:00.000Z",
    updatedAt: "2026-12-07T00:00:00.000Z",
  },
  slides: {
    title: {
      schemaVersion: 1,
      id: "title",
      kind: "content",
      layout: { type: "stack" },
      slots: {},
      notes: "Open with the business objective.",
    },
    architecture: {
      schemaVersion: 1,
      id: "architecture",
      kind: "content",
      layout: { type: "stack" },
      slots: {},
      notes: "Explain the governed serving path.",
    },
  },
};

export default function Presentations() {
  const [document, setDocument] = useState(initialDocument);
  const [activeSlide, setActiveSlide] = useState("title");
  const [brandName, setBrandName] = useState<keyof typeof brands>("Databricks");
  const [history, setHistory] = useState<PresentationDocument[]>([]);
  const [enabled, setEnabled] = useState(true);
  const resolved = useMemo(
    () =>
      resolvePresentationBrand(brands[brandName], {
        fonts: [
          { family: "DM Sans", exportEligible: true },
          { family: "DM Mono", exportEligible: true },
        ],
      }),
    [brandName],
  );
  const updateTitle = (title: string) => {
    setHistory((items) => [...items, document]);
    setDocument((value) => ({
      ...value,
      deck: { ...value.deck, title, revision: value.deck.revision + 1 },
    }));
  };
  const download = (format: "native" | "html") => {
    const content =
      format === "native"
        ? JSON.stringify({ document, brand: resolved }, null, 2)
        : `<!doctype html><html><body><h1>${document.deck.title}</h1></body></html>`;
    const link = window.document.createElement("a");
    link.href = URL.createObjectURL(
      new Blob([content], { type: format === "native" ? "application/json" : "text/html" }),
    );
    link.download = `${document.deck.id}.${format === "native" ? "json" : "html"}`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return (
    <main className="flex h-full min-h-0 flex-col gap-3 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          aria-label="Presentation title"
          value={document.deck.title}
          onChange={(event) => updateTitle(event.target.value)}
        />
        <Button variant="outline" onClick={() => setEnabled((value) => !value)}>
          {enabled ? "Disable presentations" : "Enable presentations"}
        </Button>
        {Object.keys(brands).map((name) => (
          <Button
            key={name}
            variant={brandName === name ? "default" : "outline"}
            onClick={() => setBrandName(name as keyof typeof brands)}
          >
            {name}
          </Button>
        ))}
        <Button
          disabled={!enabled}
          onClick={() => updateTitle(`${document.deck.title} — executive summary`)}
        >
          Agent follow-up
        </Button>
        <Button
          variant="outline"
          disabled={history.length === 0}
          onClick={() => {
            const prior = history.at(-1);
            if (!prior) return;
            setDocument(prior);
            setHistory((items) => items.slice(0, -1));
          }}
        >
          Undo
        </Button>
        <Button variant="outline" onClick={() => download("native")}>
          Export native
        </Button>
        <Button variant="outline" onClick={() => download("html")}>
          Export HTML
        </Button>
      </div>
      <div
        className="min-h-0 flex-1 overflow-hidden rounded-md border"
        style={{
          background: resolved.colors.canvas.surface,
          color: resolved.colors.canvas.foreground,
        }}
      >
        {enabled ? (
          <PresentationEditor
            document={document}
            activeSlideId={activeSlide}
            onActiveSlideChange={setActiveSlide}
            onDispatch={() => undefined}
            onUndo={() => {
              const prior = history.at(-1);
              if (prior) setDocument(prior);
            }}
            stage={
              <div className="grid min-h-[28rem] place-items-center p-8 text-center">
                <div>
                  <p className="text-sm opacity-70">
                    {brandName} · revision {document.deck.revision}
                  </p>
                  <h1 className="text-4xl font-semibold">{document.deck.title}</h1>
                  <p className="mt-4">{document.slides[activeSlide]?.notes}</p>
                </div>
              </div>
            }
          />
        ) : (
          <div className="grid min-h-[28rem] place-items-center p-8 text-center">
            <div>
              <h2 className="text-xl font-semibold">Presentations disabled</h2>
              <p className="mt-2">
                Saved revision {document.deck.revision} remains available and will reopen unchanged.
              </p>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
