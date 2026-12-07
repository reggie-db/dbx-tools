import { App, PostMessageTransport } from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "Presentation editor", version: "1" });
const status = document.querySelector<HTMLElement>("#status")!;
const title = document.querySelector<HTMLElement>("#title")!;
const refresh = document.querySelector<HTMLButtonElement>("#refresh")!;
let input: Record<string, unknown> = {};

app.ontoolinput = ({ arguments: next }) => {
  input = next ?? {};
  status.textContent = "Presentation ready";
};
app.ontoolresult = (result) => {
  const structured = result.structuredContent as
    { revision?: { document?: { deck?: { title?: string } } } } | undefined;
  title.textContent = structured?.revision?.document?.deck?.title ?? "Presentation";
  status.textContent = result.isError ? "Could not open presentation" : "Current revision loaded";
};
refresh.addEventListener("click", async () => {
  status.textContent = "Refreshing";
  try {
    await app.callServerTool({ name: "presentation_open", arguments: input });
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : "Refresh failed";
  }
});
void app.connect(new PostMessageTransport(window.parent, window.parent));
