import { slidesCoverUrl } from "@dbx-tools/shared-slides";

/** Leaves connections free for deck actions while covers render on an HTTP/1.1 host. */
const MAX_CONCURRENT_COVERS = 2;

let active = 0;
const waiting: Array<() => void> = [];

/** Hand the slot to the next row, or free it. */
function release(): void {
  const next = waiting.shift();
  if (next) next();
  else active -= 1;
}

/** Resolves once a slot is free. Rejects, without taking one, when the row goes away first. */
async function acquire(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  if (active < MAX_CONCURRENT_COVERS) {
    active += 1;
    return;
  }
  await new Promise<void>((resolve, reject) => {
    const start = () => {
      signal.removeEventListener("abort", cancel);
      resolve();
    };
    const cancel = () => {
      waiting.splice(waiting.indexOf(start), 1);
      reject(signal.reason);
    };
    waiting.push(start);
    signal.addEventListener("abort", cancel, { once: true });
  });
}

/** Covers already shown by one picker, by deck id. A newer version replaces the older one. */
export type CoverCache = Map<string, { version: string; image: Blob }>;

/** Load a deck's cover image. Undefined when the deck has none or it could not be rendered. */
export async function loadCover(
  basePath: string,
  deckId: string,
  signal: AbortSignal,
): Promise<Blob | undefined> {
  await acquire(signal);
  try {
    const response = await fetch(slidesCoverUrl(basePath, deckId), {
      credentials: "include",
      signal,
    });
    return response.status === 200 ? await response.blob() : undefined;
  } finally {
    release();
  }
}
