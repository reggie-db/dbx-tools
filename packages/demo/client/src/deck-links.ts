import { slidesDeckIdFromLink } from "@dbx-tools/shared-slides";
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";

/** Open a deck link from the chat on the Slides page instead of in a new tab. */
export function useDeckLinks() {
  const navigate = useNavigate();
  return useCallback(
    (url: URL): boolean => {
      const id = slidesDeckIdFromLink(url, window.location.origin);
      if (!id) return false;
      void navigate(`/slides?${new URLSearchParams({ id })}`);
      return true;
    },
    [navigate],
  );
}
