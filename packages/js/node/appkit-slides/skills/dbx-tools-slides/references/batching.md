# Safe batching

Load known tools together instead of one search/load turn per operation:

```json
{
  "toolNames": [
    "slides_deck_list",
    "slides_deck_get_info",
    "slides_deck_get_slide",
    "slides_deck_list_templates",
    "slides_deck_update_slide",
    "slides_deck_validate",
    "slides_deck_lint"
  ]
}
```

Saved-brand lookup (`generator__list_brands`), template discovery (`slides_deck_list_templates`), and independent official-source research can be requested in one model step. Streaming brand generation is a separate direct tool call; do not hide it inside Code Mode. In code mode, parallelize only calls that do not depend on each other:

```ts
const [decks, templates] = await Promise.all([
  external_slides_deck_list({}),
  external_slides_deck_list_templates({}),
]);
return { decks, templates };
```

When the native schema exposes `targetDeck`, include the same confirmed deck id on every deck-specific call below; omission uses the initialized session default, not the most recently created deck. Never share mutable target selection between calls.

Known slide ids on a stable target are independent reads. Fetch known source URLs together only after search returned those URLs:

```ts
const slides = await Promise.all([
  external_slides_deck_get_slide({ slideId: "problem" }),
  external_slides_deck_get_slide({ slideId: "architecture" }),
]);
return slides;
```

Batch multiple same-slide changes in one supported mutation array, then sequence later writes with the returned revision:

```ts
const first = await external_slides_deck_update_slide({
  slideId: "architecture",
  baseRevision: currentRevision,
  mutations: [
    { op: "slide.set", slideId: "architecture", path: "/title", value: "Architecture" },
    {
      op: "slide.set",
      slideId: "architecture",
      path: "/notes",
      value: "Evidence: official source",
    },
  ],
});
const second = await external_slides_deck_update_slide({
  slideId: "scorecard",
  baseRevision: first.revision,
  mutations: [{ op: "slide.set", slideId: "scorecard", path: "/title", value: "Results" }],
});
return second;
```

Unsafe:

```ts
await Promise.all([writeSameDeckA(), writeSameDeckB()]);
await Promise.all([restoreDeck(), validateDeck()]);
```

Required barrier: confirm target, read revision, commit one supported batch, carry returned revision, finish all writes, then verify the final target.

After the last write resolves, validate and lint that same bound deck. Independent final checks may share a batch only after that barrier:

```ts
const committed = await external_slides_deck_update_slide({
  slideId: "architecture",
  baseRevision: currentRevision,
  mutations: [
    {
      op: "slide.set",
      slideId: "architecture",
      path: "/notes",
      value: "Final source check complete",
    },
  ],
});
const [validation, lint] = await Promise.all([
  external_slides_deck_validate({}),
  external_slides_deck_lint({ slideIds: "all", layers: "both" }),
]);
return { revision: committed.revision, validation, lint };
```

If a target read still names the source deck after create, stop before these writes. Resolve the supported target connection and confirm identity again. If unavailable, return that limitation; neither an invented `deckId` field nor restoring the default deck is a fallback.
