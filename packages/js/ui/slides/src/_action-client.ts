import {
  SLIDES_DECK_ACTION_SCHEMAS,
  SlidesActionErrorSchema,
  slidesActionUrl,
  type SlidesDeckAction,
  type SlidesDeckActionInput,
  type SlidesDeckActionOutput,
} from "@dbx-tools/shared-slides";

/** A refused or failed native deck action. */
export class SlidesActionFailure extends Error {
  constructor(
    message: string,
    /** HTTP status of the refusal. 409 means the supplied revision was stale. */
    readonly status: number,
  ) {
    super(message);
    this.name = "SlidesActionFailure";
  }

  /** The deck changed since it was listed. */
  get stale(): boolean {
    return this.status === 409;
  }
}

/** Call one allowlisted native deck action through the AppKit proxy and validate the answer. */
export async function callSlidesAction<A extends SlidesDeckAction>(
  basePath: string,
  action: A,
  input: SlidesDeckActionInput<A>,
  options: { deckId?: string; signal?: AbortSignal } = {},
): Promise<SlidesDeckActionOutput<A>> {
  const response = await fetch(slidesActionUrl(basePath, action, options.deckId), {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
    signal: options.signal,
  });
  if (!response.ok) {
    const failure = SlidesActionErrorSchema.safeParse(await response.json().catch(() => undefined));
    throw new SlidesActionFailure(
      failure.success ? failure.data.error.message : `Slides request failed (${response.status}).`,
      response.status,
    );
  }
  return SLIDES_DECK_ACTION_SCHEMAS[action].output.parse(
    await response.json(),
  ) as SlidesDeckActionOutput<A>;
}
