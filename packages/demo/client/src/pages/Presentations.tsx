import { SavedPresentations } from "@dbx-tools/ui-presentation/saved";
import { useSearchParams } from "react-router-dom";

export default function Presentations() {
  const [searchParams, setSearchParams] = useSearchParams();
  return (
    <SavedPresentations
      presentationId={searchParams.get("id") ?? undefined}
      onPresentationChange={(id) => {
        setSearchParams((previous) => {
          const next = new URLSearchParams(previous);
          next.set("id", id);
          return next;
        });
      }}
    />
  );
}
