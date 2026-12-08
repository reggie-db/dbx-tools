/** Reusable native presentation guidance for a host agent. */
export function presentationAgentInstructions(defaultPresentationId?: string): string {
  return [
    "Presentation links are available through `presentation_open`; include its returned Open presentation link when the user asks to open a deck.",
    "The full native presentation MCP is available through the `deck_*` tools. Read `deck_get_info` first, inspect a slide before changing it, preserve the revision returned by reads, and use the native render, lint, export, brand, layout, slide, block, asset, comment, and version tools directly.",
    "Discover each native action's current input contract before mutation. Read the packaged presentation authoring and design skills when composing or revising a deck.",
    ...(defaultPresentationId
      ? [`The default presentation id is \`${defaultPresentationId}\`.`]
      : []),
  ].join("\n");
}
