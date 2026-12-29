import type { SlidesDeck } from "@dbx-tools/shared-slides";
import { PresentationIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { type CoverCache, loadCover } from "./_cover-client.ts";

/**
 * Small picture of a deck's first slide, loaded once its row is on screen. A presentation
 * icon holds the space while it loads and stays when there is no picture.
 */
export function DeckCover({
  deck,
  basePath,
  cache,
}: {
  deck: SlidesDeck;
  /** Plugin route prefix. The icon stays when the plugin serves no covers. */
  basePath?: string;
  /** Outlives the rows, so reopening the picker does not ask for unchanged covers again. */
  cache: CoverCache;
}) {
  const frameRef = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  const [image, setImage] = useState<Blob>();
  const [src, setSrc] = useState<string>();
  // Native storage does not open decks in the trash.
  const source = deck.trashedAt ? undefined : basePath;

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame || source === undefined) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      setVisible(entries.at(-1)?.isIntersecting ?? false);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [source]);

  const version = `${deck.revision}:${deck.updatedAt}`;
  useEffect(() => {
    if (!visible || source === undefined) return;
    const saved = cache.get(deck.id);
    if (saved) setImage(saved.image);
    if (saved?.version === version) return;
    const controller = new AbortController();
    loadCover(source, deck.id, controller.signal)
      .then((loaded) => {
        if (controller.signal.aborted) return;
        if (loaded) cache.set(deck.id, { version, image: loaded });
        else cache.delete(deck.id);
        setImage(loaded);
      })
      .catch(() => {
        // The icon stays; the next time the row is shown tries again.
      });
    return () => controller.abort();
  }, [cache, deck.id, source, version, visible]);

  useEffect(() => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    setSrc(url);
    return () => {
      setSrc(undefined);
      URL.revokeObjectURL(url);
    };
  }, [image]);

  return (
    <span
      ref={frameRef}
      data-slot="slides-deck-cover"
      aria-hidden="true"
      className="grid h-9 w-16 shrink-0 place-items-center overflow-hidden rounded-[3px] border border-border bg-muted text-muted-foreground"
    >
      {src ? (
        <img
          src={src}
          alt=""
          decoding="async"
          className="size-full object-cover"
          onError={() => setSrc(undefined)}
        />
      ) : (
        <PresentationIcon className="size-4" />
      )}
    </span>
  );
}
