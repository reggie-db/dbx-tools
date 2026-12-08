import { SlidesHost } from "@dbx-tools/ui-slides";
import { useSearchParams } from "react-router-dom";

export default function Slides() {
  const [searchParams, setSearchParams] = useSearchParams();
  return (
    <SlidesHost
      deckId={searchParams.get("id") ?? undefined}
      onDeckChange={(id) => {
        setSearchParams((previous) => {
          const next = new URLSearchParams(previous);
          next.set("id", id);
          return next;
        });
      }}
    />
  );
}
