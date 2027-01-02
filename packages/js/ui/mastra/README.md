# @dbx-tools/ui-mastra

Add a React chat surface to
[@dbx-tools/appkit-mastra](../../node/appkit-mastra). The package supports
streaming, model selection, AI/BI Genie progress, charts, tables, approvals,
history, threads, export, and MLflow feedback.

## Quick start

```tsx
import { MastraChat } from "@dbx-tools/ui-mastra/react";
import "@dbx-tools/ui-mastra/styles.css";

export function Assistant() {
  return <MastraChat showModelPicker enableExport />;
}
```

The stylesheet imports the shared [@dbx-tools/ui](../appkit) foundation. The
host application must also load Databricks AppKit UI styles.

Package contents:

- Drop-in `MastraChat` component that reads the plugin client config and
  wires itself to the default agent.
- Reload recovery for agent-backed background turns: active run metadata is
  persisted per agent and thread, the cached stream reconnects after a page
  reload, and the final persisted history is refreshed when recovery completes.
- Headless `useMastraChat()` driver for apps that want the same transport logic
  with custom layout.
- Persistent `MastraAssistant` application shell with a docked, resizable panel,
  dock/overlay/page modes, every edge, optional resizing, external controls, and
  route-stable chat state.
- Controlled `ChatView` for hosts that own messages, streaming, model state, and
  route calls themselves.
- `MastraPluginClient` combines Mastra's official AI SDK chat route, native
  memory APIs, and AppKit-Mastra model, suggestion, feedback, chart, and
  statement routes.
- Tool-approval support for suspended Mastra `requireApproval` calls, including
  resumed-stream handling. An email-shaped input (the `send_email` tool)
  renders as a formatted To / Cc / Subject / Markdown-body preview rather than
  raw JSON.
- Expandable previews of tool inputs and results.
  Meaningful request/response pairs use compact accessible tabs with one JSON
  control on the tab row. Structured payloads use the shared `RecordPreview`,
  remove sole conventional envelope fields recursively, and retain encoded
  JSON and embedded Markdown. The JSON toggle and copy control use the same
  bounded preview. Large payloads show a truncation notice.
- Streaming response Markdown uses Streamdown. The package stylesheet enables
  Tailwind Typography for paragraph, heading, and list spacing; consuming apps
  do not need to register that plugin separately. Scope app-specific Markdown
  styling to `.aui-assistant-markdown` or `.aui-tool-markdown`.
- Typed per-turn application context through Mastra's native `RequestContext`
  and server-side `requestContextSchema`.
- Inline embed rendering for `[chart:<id>]` and `[data:<id>]` markers produced by
  the server plugin.
- Conversation sidebar with new, select, rename, delete, active-thread, and
  background-streaming states, plus a per-row cancel for a running thread.
- Placeable conversation UI: dock the list left or right, switch to an
  editor-style tab strip across the top, turn it off, or let `auto` pick between
  a side panel and tabs from the chat's own width.
- Concurrent threads: run several conversations at once, switch between them
  while each keeps streaming, and cancel any one independently. Abort routing
  is per thread, with no shared client state.
- Mid-turn steering queue: messages submitted while a turn streams stack up as
  pending steers. They drain oldest-first when the turn ends. Each queued item
  can be sent now (interrupting the current turn), removed, or dragged to
  reorder the queue.
- Export menu for PDF and Markdown, resolving charts and tables so
  exported conversations remain useful offline.

## Choose a UI package

Use native `@databricks/appkit-ui` for its general primitives, AI/BI Genie chat,
or Model Serving hooks with native AppKit plugins.

Use this package when the server is
[@dbx-tools/appkit-mastra](../../node/appkit-mastra) and the UI needs to
understand Mastra-specific behavior:

- Mastra's official AI SDK chat stream, native resource-scoped memory APIs, and
  the plugin's model, suggestion, feedback, chart, and statement routes.
- Suspended `requireApproval` tool calls resumed through native `resumeData`.
- Genie writer events rendered as inline tool progress rather than only a
  terminal answer.
- `[chart:<id>]` and `[data:<id>]` assistant markers rendered as ECharts charts
  and sortable tables.
- Concurrent multi-thread streaming, per-thread cancel, and a mid-turn steering
  queue. Submit while running to enqueue, drain oldest-first, or send any item
  immediately to interrupt. The native AppKit chat surface runs one turn at a time and
  has no steering.
- Conversation export that resolves those embeds into Markdown or PDF.

Import the AppKit UI stylesheet before this package's stylesheet. Mount the chat
inside the application's authentication boundary. Agent chat can use either
user identity or service-principal identity according to the server plugin's
configuration. Direct Genie chat requires the signed-in user's on-behalf-of
(OBO) context.

`MastraChat` reads the `mastra` plugin's published `clientConfig()` payload
through AppKit. The payload supplies the mount path, default agent, registered
agents, feedback availability, background-turn support, and chat identity
behavior. Don't hard-code plugin routes in browser code.

Use [@dbx-tools/ui](../appkit) for common AppKit, authentication, email, and
search components.

## Configure styles

```css
@import "@databricks/appkit-ui/styles.css";
@import "@dbx-tools/ui-mastra/styles.css";
```

The stylesheet imports the shared `@dbx-tools/ui` foundation and registers
this package's React files with Tailwind. It does not define design tokens. The
chat UI uses AppKit semantic tokens from the host app.

Keep the imports in that order. The Mastra stylesheet consumes the optional
semantic typography and density variables published by `BrandProvider` or
`applyBrandContext()`. Its public `data-slot` selectors have enough specificity
to survive broad host resets such as `button { font: inherit }`; hosts should
style the documented brand variables or public component props instead of
targeting internal Tailwind class combinations.

## Add a persistent assistant

Mount `MastraAssistant` inside the app's existing authentication gate and above
the route outlet. Closing the panel hides its presentation without unmounting
the chat driver, so drafts, threads, and active streams survive page navigation.

```tsx
import { MastraAssistant, useMastraAssistant } from "@dbx-tools/ui-mastra/react";

const AskAboutStore = ({ storeId }: { storeId: string }) => {
  const assistant = useMastraAssistant<{ storeId: string; route: string }>();
  return (
    <button onClick={() => assistant.open({ storeId, route: window.location.pathname })}>
      Ask assistant
    </button>
  );
};

export function App() {
  return (
    <MastraAssistant
      side="right"
      resizable={{ defaultSize: 480, minSize: 360, storageKey: "assistant-size" }}
      title="Workflow assistant"
      icon={false}
      toolbarHeight={48}
      launcher={{ position: "bottom-right", label: "Open assistant" }}
      chat={{
        showModelPicker: true,
        enableExport: true,
        threadPlacement: "top",
        emptyState: false,
      }}
    >
      <RouterAndAuthenticatedApplication />
    </MastraAssistant>
  );
}
```

The desktop default is `mode="dock"`, which reflows the child application and
keeps its controls visible. Use `mode="overlay"` only when covering application
content is intentional.

For a full-page chat route, use `mode="page"` inside the app's bounded content
area. It stays open, fills that area below the app header, and omits the launcher,
Close button, and resize handle. Pass `children={null}` when there is no adjacent
application content.

The built-in icon-only launcher uses the official monochrome Databricks Genie
glyph and follows the host theme through the button's foreground color. Keep
`launcher.label` as its accessible name, or replace the glyph with
`launcher.icon`.

`side` accepts `top`, `right`, `bottom`, or `left`. Set `resizable={false}` to
lock size, `launcher={false}` when every launch comes from
`useMastraAssistant()`, `header={false}` to place New, History, and Close beside
the conversation pills. With the header enabled those controls move into it and
the conversation pills remain on their own second row on wide panels. On narrow
panels, the conversation drawer button replaces the header icon without a second
navigation row. Replace `icon`, `closeIcon`,
`newConversationIcon`, `historyIcon`, and `launcher.icon`; set `icon={false}` for
a title-and-actions header and `toolbarHeight` to align it with the host toolbar.

Set `chat.emptyState={false}` to omit the welcome block while keeping starter
suggestions and the composer, or pass a React node to replace it.

Below `mobileBreakpoint`, dock and overlay panels become focus-contained modal
overlays with a Close button and Escape dismissal while the covered application
is inert. Page mode remains in the app layout and is not dismissible. Both use the
same compact header, conversation drawer, transcript, and composer. A `storageKey`
retains horizontal and vertical sizes independently for resizable panels.

`MastraAssistant` remains mounted when closed, which preserves drafts, scroll
state, active streams, and independent horizontal and vertical sizes.

## Render a drop-in chat

```tsx
import { MastraChat } from "@dbx-tools/ui-mastra/react";

export function App() {
  return (
    <MastraChat
      agentId="analyst"
      showModelPicker
      threadPlacement="auto"
      enableExport
      className="h-dvh"
    />
  );
}
```

`MastraChat` provides the bundled client for the AppKit-Mastra plugin. It reads the
plugin's published client config, creates a `MastraPluginClient`, streams turns
through Mastra's official AI SDK chat route, hydrates native memory, and renders
the controlled `ChatView`. When Mastra returns persisted `messages` without a
precomputed `uiMessages` projection, history hydration uses Mastra's native
`convertMessages(...).to("AIV5.UI")` conversion.

Activity retains native order in one shared recursive tree. Genie snapshots enrich
nested thought, query, and result rows by call/message/attachment identity. SQL,
Markdown, recursive JSON, and available datasets use the existing formatters and
interactive table; no extra result fetch is made. Opening Genie shows those
semantic rows first. A trailing, initially closed **Raw request / response** row
keeps native payload inspection separate and lazy, using the existing bounded
preview rather than repeating the semantic tree.
Direct Genie answer placement and diagnostic permissions are unchanged.
Active thoughts expand only within an open parent and collapse when finished;
they never open a closed activity group. Model selection uses one native route
row, including when history also contains the older correlated status update.

Agent Mode preserves native content-part indices, operation status and
query/statement relationships. Repeated query-output and typed-preview artifacts
enrich one result while separate narrative parts remain visible. Typed previews
use DataGrid's numeric sorting, formatted headers/values, column controls and CSV;
their original cell values remain available for export. The activity preview
bounds rows, columns and displayed cell text without another result fetch.
Genie uses the existing lamp icon and keeps the full question inside its details.

Meaningful request and response payloads use subtle keyboard-operable tabs.
Empty-object placeholders remain plain Request / Empty response sections;
missing output never creates a response tab. Each panel keeps its existing
bounded payload formatter and header braces control.

Built-in labels come from optional producer metadata, not result interpretation
in the UI. Successful positive batch loading reads `Loaded N tools`; structured
search distinguishes results from actual auto-loaded tools; structured skill
loading reads `Skill ready`. Failures and partial results take precedence.
Text-returning skills keep their native output. Older messages without metadata
retain generic labels.

Timers use observed live execution transitions, never queued tool calls or
approval waiting. Initial/reloaded events without starts and untimed Genie
thoughts omit durations. Session clocks freeze on termination; completed thought
labels include a duration only at one second or more. A single shared subscription
updates mounted clocks. Semantic icons pulse with stable independent phases;
pending/terminal rows and reduced-motion layouts do not animate.
The root remains Activity with subordinate current-operation context and semantic
step/thought counts rather than raw snapshot volume. Its right-aligned total uses
the native turn timestamps or an observed live turn transition, never a sum of
overlapping calls. Terminal totals freeze; history without a reliable interval
stays untimed.

Configure the client with these options:

- `agentId` selects a registered agent and defaults to the plugin default agent.
- `genieSpace` selects a configured Genie alias and bypasses the agent.
- `showModelPicker` fetches `/models` and sends `X-Mastra-Model` overrides.
- `showWorkspaceIndicator={false}` hides the compact workspace token that is
  enabled by default in development. The token shows the configured Databricks
  profile name of the client serving chat. Without a profile, it falls back to
  the Accounts API workspace name when accessible, and is hidden otherwise. It
  remains independent of `showModelPicker`.
- `showSelectedModel` adds the friendly model name to the assistant footer as
  soon as routing completes, with the concrete serving endpoint on hover or
  keyboard focus. It is off by default.
- `expandReasoning` controls inline native Reasoning and explicitly typed Thinking
  rows. It defaults to `"auto"`: the latest thought of a running turn opens within an
  already-open parent and stays open through reasoning end, tool activity, and answer
  text until a newer thought begins or the turn completes. Activity lists a
  `Selected <model>` event only when AI Decide chose the endpoint.
  `false` starts closed and `true`
  starts open. Manual row and root choices win over streaming updates, including
  completion. Ordinary pre-tool prose remains progress, never inferred reasoning.
- `resultTitle` returns the toolbar title for a statement result table, given its
  `statementId` and `data`. Tables are untitled by default. The toolbar mentions
  rows only when a result is truncated ("Showing 100 of 200 rows") or empty.
- `metrics` adds one or more right-aligned per-turn footer counters: `tokens`,
  `time`, `dbu`, or `usd`. It is off by default. Hovering or focusing the
  metric group shows all four values even when only a subset is visible.
- `enableRetry={false}` hides retry actions. Retry is enabled by default.
- `onModelRoute` receives the concrete endpoint as soon as routing completes.
- `onModelUsage` receives the latest cumulative tokens after each completed
  model step, along with the resolved endpoint, AI Decide observation when
  applicable, plus estimated DBU cost when Databricks publishes token rates.
  `onModelRoute` also carries the selected standard list-price row and
  Databricks USD-per-DBU prices by cloud so clients can derive cloud-specific
  costs while response text is still streaming.
- `composerActions` places host-owned per-turn controls beside the model
  selector without replacing the built-in composer.
- `modelSelectorActions` places host-owned controls inside the model menu after
  the endpoint choices. Supply it only when the active agent supports that
  option, such as a Genie transport toggle.
- `composerLeadingActions` places attachment or app actions on the left side of
  the fixed composer footer. The textarea grows above it to a cap, then scrolls.
  Model and Send/Stop stay pinned bottom-right.
- `suggestions` overrides Genie starter questions. Omit it to auto-fetch
  `/suggestions`, or pass `[]` to hide suggestions.
- `threadPlacement` chooses where conversation management renders, or turns it
  off. See [Place the conversation list](#place-the-conversation-list).
- `enableThreads: false` also sets
  `threadPlacement: "disabled"`.
- `threadId` and `onThreadIdChange` let a host bind the active conversation to
  URL state or another external selector. Unknown external IDs are replaced by
  a new thread and reported with the `missing` reason. React Router hosts can
  import `useChatThreadQuery` from `@dbx-tools/ui-mastra/router` and spread
  its result onto `MastraAssistant`. Only this entry point needs `react-router-dom`.
- `conversationHistory="browser"` sends the complete browser-held transcript
  with each turn for agents without Mastra memory. The default `"memory"`
  sends only the newest message because the persisted Mastra thread is the
  authoritative history. With `genieSpace`, `"browser"` skips Mastra memory and
  leaves the conversation out of Genie conversation lists in the same browser.
  Genie still stores it, so other browsers list it.
- `browserPersistence` stores that transcript by plugin mount, agent, and
  thread. On a gated host, the key also includes the signed-in email. If the
  gate cannot confirm an identity, the chat stays in memory. Ungated hosts
  and platform addresses where the gate is disabled use browser-wide keys.
  Pass `true` for the default 100-message limit or `{ maxMessages }` to set a bound.
- `enableExport` adds whole-conversation and per-message export affordances.
- Feedback defaults to auto: thumbs, dislike, and comment controls appear when
  the server reports MLflow feedback is available and a turn produced a trace
  id. Set `enableFeedback={false}` to hide them. Diagnostic actions remain
  independent of feedback controls.

### Open chat diagnostics

Mastra assistant footers offer **Open MLflow trace** when the viewer can read
the configured experiment and the message has a server-created trace identity.
Completed messages retain that identity through persisted history, including
older-message pagination. Legacy messages without it have no trace action.
Calling Genie as a Mastra tool does not change diagnostic ownership.

Direct Genie footers instead offer **Open Genie conversation**, targeting the
active conversation, only after the server confirms the viewer can manage that
space. The check uses the existing `genie` API scope under the signed-in user's
OBO identity. Non-managers and failed, unsupported, or canceled checks receive
no action. Authorization discovery runs independently from message streaming,
history, cancellation, and terminal delivery; an action can appear later without
changing the response state. Both actions open a separate tab.

Post-turn follow-ups follow the policy published by AppKit-Mastra. Native Genie
questions and persisted `data-follow-up-suggestions` parts use the same
near-duplicate filter and source round-robin. After a turn settles, the latest
questions render through `SuggestionPills` at the end of the scrollable
transcript. They disappear when the next user turn starts and remain available
after history hydration because generated suggestions are persisted on the
assistant message.

### Handle links in the chat

Agents link to what they made with a normal Markdown link. A link within your
app opens in a new tab, and other sites ask first. To handle a link yourself,
return `true` from `onLinkClick`:

```tsx
<MastraChat
  onLinkClick={(url) => {
    const deck = slidesDeckIdFromLink(url, window.location.origin);
    if (!deck) return false;
    navigate(`/slides?id=${encodeURIComponent(deck)}`);
    return true;
  }}
/>
```

`slidesDeckIdFromLink` comes from `@dbx-tools/shared-slides`. It reads the links
the Deck Builder agent returns. Without a handler, they open the deck viewer.

## Use direct Genie chat

Use `genieSpace` when the application needs the same chat shell without a
supervisor agent:

```tsx
<MastraChat genieSpace="sales" threadPlacement="auto" enableExport />
```

Set `genieVisualization="image"` to show Genie's original rendered PNG in the
Chart tab while keeping the linked query result in the Table tab:

```tsx
<MastraChat genieSpace="sales" genieVisualization="image" />
```

The alias comes from the server plugin's `genieSpaces`. The client still uses
AI SDK `UIMessage` streams and the same `ChatView`. Genie conversations replace
Mastra threads and Genie messages remain the visible history. When Mastra
memory is configured, the server injects resource-scoped semantic recall and
saves completed direct turns without replacing Genie's conversation ownership.

Turns and history require the Genie Agent API and never fall back to classic
Genie message polling. The sidebar filters the Genie conversation listing to
Agent Mode conversations. Genie decides whether a query result appears in the
answer. Visualizations that Genie places in its answer render at that position
through AppKit UI's native `GenieQueryVisualization`, with Chart and Table tabs,
unless image mode is selected. This does not invoke a supervisor or the Mastra
Model Serving chart planner. Query results that Genie does not place are not
appended as tables; they remain in the Genie activity details.

Direct mode requires the signed-in user's Databricks OBO context. It supports
new/select/delete conversations, history, suggestions, thoughts, exports, and
stream cancellation. It does not support conversation rename, file
attachments, MLflow feedback, approvals, background turns, or stream
reconnection. The newest 100 conversations are listed and each selected
conversation loads as one history page.

## Place the conversation list

Conversation management is on by default. Where it lives is one option:

```tsx
<MastraChat threadPlacement="top" />
```

| `threadPlacement` | Layout                                                                     |
| ----------------- | -------------------------------------------------------------------------- |
| `auto` (default)  | Left conversation list, collapsing to a drawer on a narrow chat            |
| `left` / `right`  | List docked to that edge, collapsing to an overlay drawer on a narrow chat |
| `top`             | Tab strip of open conversations, with a history menu for the rest          |
| `disabled`        | No thread UI. Pass `threadId` to reopen a specific conversation            |

The docked placements render the sidebar as an inline column with a persisted
show/hide toggle. Below 768px of chat width the panel becomes an overlay drawer
on the same edge, so the transcript never loses room. The drawer is
session-scoped and starts closed, and closes itself after a selection.

If the conversation list fails to load, select **Retry** in the sidebar, drawer,
or history menu. Previously loaded conversations remain available during a
refresh. For a controlled `ChatView`, pass `threadsError` and `onRetryThreads`
to provide the same recovery action.

The composer accepts images from the upload action, drag and drop, or clipboard
paste. Oversized images use the same client-side resize path before submission.

The `top` placement is the editor-tab model: each open conversation is a tab with
its title, a spinner while it is working, and a close affordance
that only takes the tab off the strip (the conversation stays in history). A `+`
starts a fresh conversation. The history button opens the full sidebar as a
menu, so rename, delete, and cancel still work on conversations that aren't on
the tab strip.

Closing the active tab moves to a neighboring one, or starts a fresh conversation
when it was the last tab open. The ordered open set persists separately from
history, so reload restores only the conversations the user actually left open.
Selecting a history entry opens it as a tab; other recent conversations stay in
history rather than being seeded into the strip.

For agent-backed chat, selecting a conversation fetches only the newest 20
native memory messages. Scrolling upward requests the next page and prepends it
without moving the reader's viewport. Agent turns still send only the new user
message. Mastra loads the remembered transcript server-side. Direct Genie mode
loads the selected Genie conversation in one page.

`auto` measures the chat's own element rather than the viewport, so a chat
embedded in a split view or side panel switches to tabs on the space it actually
has instead of waiting for the window to shrink.

## Use the headless driver

```tsx
import { ChatView, useMastraChat } from "@dbx-tools/ui-mastra/react";

export function CustomChat() {
  const chat = useMastraChat({
    agentId: "analyst",
    showModelPicker: true,
    threadPlacement: "left",
  });

  return <ChatView {...chat} className="h-full" />;
}
```

Use `useMastraChat()` when you want package transport behavior with your own
layout. The hook owns streaming, aborts, history paging, thread
selection, model overrides, suggestions, exports, approvals, and feedback state.

## Pass typed application context

`requestContext` accepts a typed plain record, Mastra `RequestContext<T>`, or a
per-turn resolver. The driver snapshots it when a message is submitted and
keeps that snapshot with queued steers, regeneration, and approval continuation.

```tsx
import { RequestContext } from "@mastra/client-js";

type StoreContext = { storeId: string; route: string };

const chat = useMastraChat<StoreContext>({
  requestContext: () =>
    new RequestContext<StoreContext>([
      ["storeId", selectedStore.id],
      ["route", location.pathname],
    ]),
});
```

On the server, declare the same contract with Mastra's native
`requestContextSchema` on `createAgent<StoreContext>()`. Application context
cannot override the authenticated memory resource, thread, user, scopes, model,
or trace fields stamped by AppKit-Mastra. Direct Genie chat forwards the same
native context as reference data for its one Agent Mode user message.

## Build a controlled chat surface

```tsx
import { ChatView, type ChatViewProps } from "@dbx-tools/ui-mastra/react";

export function ReviewChat(props: ChatViewProps) {
  return <ChatView {...props} className="h-[640px]" />;
}
```

`ChatView` is presentational. It renders the header, model picker, conversation
sidebar, transcript, tool progress, approval cards, suggestions, export controls,
feedback controls, and composer from props. Use it when your app already has a
transport or needs to combine Mastra messages with another state model.
Set `showComposer={false}` when a parent surface owns one shared input, such as a
side-by-side model comparison.

`MastraChat` shows a spinner in the model control while its live default model
is being resolved. The picker opens directly to the model families, with
`Default (<resolved model>)` first and `Other` last. Selecting a multi-model
family replaces that list with its endpoints and a Back action; a one-model
family is directly selectable. The menu uses the same compact utility type as
the composer actions, omits the already-selected model, and shows host-owned
actions plus the reasoning slider below the family list when applicable.

## Call plugin routes directly

```ts
import type { MastraClientConfig } from "@dbx-tools/shared-mastra";
import { MastraPluginClient } from "@dbx-tools/ui-mastra/support";

export async function listChatModels(clientConfig: MastraClientConfig) {
  const client = new MastraPluginClient(clientConfig);
  return client.models();
}
```

Each conversation thread runs independently: start a turn on one thread, switch
to another and start a second, and both stream concurrently. Cancel one using its
`AbortSignal` (or the driver's `onCancelThread`) without touching the others.

`MastraPluginClient` extends `@mastra/client-js` with the official AI SDK
`chatRoute` transport and AppKit-Mastra additions. It uses
`credentials: "include"` so session cookies travel with streaming and REST
calls. The React hooks wrap native memory plus model catalogs, suggestions,
chart fetches, and statement-data fetches. Use `useMastraClient()` to access the
configured client inside React. `useMastraModels()`, `useMastraDefaultModel()`,
`useMastraSuggestions()`, and `useMastraThreads()` expose route-specific state.

## Handle approvals, embeds, and feedback

The UI understands the extra events produced by
[@dbx-tools/appkit-mastra](../../node/appkit-mastra):

- Approval chunks become inline approval cards and continue the official chat
  route with Mastra's native `{ approved, reason? }` resume data. Cards prefer
  supplied approval copy and formatted email previews. Other requests get a
  short explanation through the plugin's configured fast-model resolver, with
  unchanged arguments collapsed under Request details. When no explanation is
  available, the card opens those arguments beside the tool name. Controlled `ChatView`
  hosts can provide `summarizeApproval` to use the same flow.
- A tool paused for a fresh user credential becomes a card with only Continue.
  Continuing sends a new authenticated request for the same run and tool call; it
  never approves anything. The card returns after a reload.
- Native tool-call and tool-result payloads remain complete. Event previews
  bound large strings and collections without modifying the native payload.
  Genie keeps a trailing, initially closed Details row after its semantic
  children. Details starts structured, uses a file icon distinct from the JSON
  control, and exposes full raw request/response documents on demand.
- Tables inside event details keep sorting, column visibility and export where
  available, but use a smaller header, cells and toolbar. Final response tables
  retain their normal size. Both use the same themed table surface and medium
  weight headers; Request/Response tabs use that header surface as well.
- Genie `thinking` events use the shared nested thought row. Intermediate
  answer attachments and query-result tables stay on tool
  progress, not in thoughts. Other writer events remain attached to tool
  progress, including SQL, row counts, result summaries, and chart/data
  markers.
- `[chart:<id>]` markers long-poll the chart cache and render ECharts inline.
- `[data:<id>]` markers fetch statement rows and render a sortable table with
  column toggles and CSV export.
- `[visualization:<id>]` markers fetch the same statement under OBO identity and
  render AppKit UI's native Genie Chart/Table component.
- MLflow trace headers enable per-message feedback controls when the server
  reports feedback is available. Unavailable actions are omitted. Genie written
  feedback and MLflow comments are available before voting, with a text field and
  Send feedback button in the dialog. Genie uses a neutral rating when no vote
  exists and preserves an existing vote when adding a comment. Closing the
  dialog discards the draft without submitting.

## Configure chart themes

ECharts draws to a canvas and doesn't inherit CSS colors from its frame. The
server planner provides the series palette and font stack. The browser resolves
axis, grid, title, legend, and tooltip colors from AppKit semantic tokens at
render time.

When the active `BrandContext` supplies semantic body/title typography, charts
apply it to titles, axes, and legends. Optional `colors.chart` values lead the
series cycle as baseline, expected, and range; when omitted, the existing
primary/accent plus AppKit categorical cycle remains unchanged. Long titles
wrap within narrow assistant panels, and the complete title remains available
as the chart frame's accessible label and browser tooltip.

- Theme tokens are read from the chart element, so a theme scoped to a chat
  subtree takes precedence over the document theme. Charts update when the
  document's `.dark` or `.light` class changes or when the operating-system
  color preference changes.
- AppKit darkens its tokens under `@media (prefers-color-scheme: dark)` for any
  `:root` that is not explicitly `.light`. If your host renders its own light
  chrome, pin `.light` (or `.dark`) on `:root` rather than leaving AppKit on the
  operating-system preference.

PDF export uses a light chart theme on a white print document.

## Export conversations

```tsx
<MastraChat enableExport />
```

Exports support Markdown downloads and PDF (rendered through a hidden print iframe, so the browser's Save-as-PDF dialog opens with no popup tab). Chart and data markers are
resolved during export: charts are rendered to inline SVG with ECharts' server
renderer, and data markers become real tables. Expired or missing embeds are
skipped so old transcripts still export cleanly.

The per-turn download menu also offers **Raw Events** as JSON for durable
Mastra turns. The download reads Mastra's native replay on demand rather than
keeping a second event log in browser memory. The JSON includes `userInput`
(with attachment parts), `modelRequested` when available, `modelUsed`, and
`events` in arrival order, including transient data.

Failed turns retain a Raw
Events action even without an answer. Reloaded incomplete turns retain the
action when their run is known from accepted input, response metadata or a
pending approval. Their available model, Retry and Raw Events controls use the
same compact footer row as completed turns. Available events download with a
`replay.complete` marker; suspended
or unavailable producers include the reason for incomplete replay.

Empty or
expired logs are omitted from the export menu after a lightweight availability
check when it opens. The check does not open a replay observer or download events.
Activity-only turns keep available
model, usage, retry, and trace controls without offering Markdown or PDF.
Non-durable turns do not offer Raw Events.

Final model, metric, retry and export controls stay hidden while a turn is
submitted, streaming or finishing, including earlier assistant segments in the
same turn. They appear after completion or failure.

## Copy and download content

Copy and download controls appear in message bubbles, code blocks, conversation
exports, and the data-grid CSV menu.

Copying works on hosts served over plain HTTP. An insecure context has no
Clipboard API, so a bare `navigator.clipboard.writeText` silently does nothing on
a local or intranet deployment. The package falls back to a hidden
`<textarea>` plus `document.execCommand("copy")` and reports whether the copy
actually succeeded. Downloads revoke their object URL after the temporary anchor
fires, so a long session does not accumulate blobs.

## Package exports

- `MastraChat`: self-contained drop-in chat component.
- `MastraAssistant` / `useMastraAssistant`: persistent application shell and
  external open/close/context controller.
- `useMastraChat`: headless driver that returns `ChatView` props.
- `ChatView`: controlled presentational chat shell.
- `MastraPluginClient`: native `@mastra/client-js` memory/agent APIs plus
  AppKit-Mastra model, suggestion, feedback, and embed routes.
- `useMastraClient`, `useMastraConfig`, `useMastraModels`,
  `useMastraDefaultModel`, `useMastraSuggestions`, `useMastraThreads`,
  `useChartFetch`, `useStatementFetch`: route/config hooks for controlled
  clients.
- `ThreadSidebar`: controlled conversation list, dockable to either edge.
- `ThreadTabs` / `ThreadActions`: conversation pills plus reusable New/History
  controls for the top strip or persistent assistant header.
- `ExportMenu`: shared export format menu.
- Types: `ChatViewProps`, `MastraChatProps`, `UseMastraChatOptions`,
  `MastraAssistantProps`, `MastraRequestContextInput`, `ThreadPlacement`,
  `ThreadSummary`, `ToolEvent`, `ToolProgress`, `PendingApproval`,
  `FeedbackSubmission`, and related UI contract types.

Server-side routes and event production live in
[@dbx-tools/appkit-mastra](../../node/appkit-mastra). Browser-safe route,
marker, feedback, and wire schemas live in
[@dbx-tools/shared-mastra](../../shared/mastra).
