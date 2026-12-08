import { PresentationHost } from "@dbx-tools/ui-presentation";
import { useSearchParams } from "react-router-dom";

export default function Presentations() {
  const [searchParams, setSearchParams] = useSearchParams();
  return (
    <PresentationHost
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
