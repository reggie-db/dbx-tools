# AGENTS.md

Package-scoped rules. The repository-wide rules in the root [AGENTS.md](../../../../AGENTS.md) also apply. Update this file first when these behaviors change.

## Assistant layout

For in-app assistants on desktop, prefer a docked split layout that reflows and
narrows the application pane instead of overlaying chat on top of application
content. Provide an accessible draggable separator so the user can resize the
two panes, with keyboard operation and sensible minimum widths. A launcher may
open or close the dock, but the open assistant must not cover application
controls or data. On narrow screens where a split is not usable, switch to a
dedicated full-width assistant surface or an explicit drawer with unobscured
navigation and close controls.
The default mobile chat is a persistent full-page assistant below the application
header, without a Close action. Launcher-opened assistants use the same compact
chat header and body, but remain dismissible. On narrow screens, replace the
assistant logo with its conversation-drawer toggle instead of adding another
toolbar row. Keep this composition in the shared chat layout.
The header shows the selected conversation's title and stays blank for a new
conversation. The `title` prop names the assistant for assistive technology and
is header text only when the chat has no conversation history.

## Links

A producer names something it made with a normal Markdown link whose URL works
on its own. The saved message text carries it, so add no link event, part or
store. `onLinkClick` lets the host app handle a link; without it, links in the
app open in a new tab and other origins ask first. Keep every link in the chat
on `ChatLinkSafetyContext`.

## Agent events, activity, and approvals

The root file defines the agent-status event contract. Distinguish native reasoning from ordinary text:
pre-tool text may be shown as a progress update, never relabeled as reasoning
based on its wording. Render native reasoning and explicitly typed thinking inline
in native event order through the shared recursive Activity owner. Default
`expandReasoning` to auto: the latest thought of a running turn opens only within
an already-open parent and stays open until a newer thought begins or the turn
completes. Reasoning-end events, tool activity, and answer text do not collapse
it. Never open a closed parent because a child thought starts. Explicit false/true remain available; manual row and root choices
take precedence over automatic disclosure. Use semantic icons with reduced-motion
safe running indicators. Keep expanded activity and payload rendering lazy and bounded.
Show the selected-model event only for routed selections (AI Decide); a directly chosen model is already known to the user. Its expanded row shows the decision: model probabilities, tier, confidence and how it was reached. Keep Activity as the root label, with a concise subordinate operation summary
and a total timer only when reliable turn timing is available. Do not expose
cumulative raw snapshot counts as semantic step counts. Genie uses the existing
lamp glyph; its full question belongs in details. Reconcile native result
artifacts through statement/query relationships, preserving separate narrative
parts and native operation completion. Use the existing interactive grid for
typed previews. Every tool call, nested or not, shows its payloads under the same
Request/Response bar, including calls with one payload, no parameters or an error.
Keep final model/metric and action footers hidden while a turn is submitted,
streaming or finishing, including earlier assistant segments in that turn.
Show only a necessary response-in-progress indicator until the turn settles.
A failed turn stays marked as failed, including after reload: read Mastra's
saved `error` message part, mark its Activity as failed and keep Retry on the
latest turn. Never render the saved provider error itself.
A turn outlives its connection: hosting proxies end a response after about ten
minutes. Follow a background run with `followWithReconnect` until it ends, and
report a failure only when the server does or every attempt fails. A tab that did
not start the run finds it from the unanswered message in saved history.
A nested call renders through the same `toolActivityItem` as a top-level call, at
any depth; never add a renderer for one producer's nested work. The closed row
names the current nested call, and step and issue counts include nested calls. Formatted payload views omit null and empty
fields; the raw JSON view keeps them.
Approval cards show one compact title row with a spinner while their description
loads and hide decision controls until ready. Once ready, keep the short approval
title separate from the softer description below it; raw request details remain
collapsed, and open by default only when no description is available. Do not put the full explanation into the warning-colored title.
Render a native reauthorization suspension with Continue only. A continuation
must target the original run and call and must never send an approval decision.

Durable replay and run-persistence rules are in [`packages/js/node/appkit-mastra/AGENTS.md`](../../node/appkit-mastra/AGENTS.md).
