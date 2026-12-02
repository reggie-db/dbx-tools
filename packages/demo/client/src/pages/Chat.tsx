import { Button } from "@databricks/appkit-ui/react";
import { MastraChat, useChatThreadQuery } from "@dbx-tools/ui-mastra/react";
import { BoxIcon, RouteIcon, SearchIcon, ServerIcon, ShapesIcon } from "lucide-react";
import { Link } from "react-router-dom";
import { ChatSettingsMenu, useChatPreferences } from "@/chat-preferences";

// Focused chat surface: streaming, tool-session pills, approvals, model
// selection, history, threads, export, and direct Genie selection.

const DOCKED_DEMOS = [
  { path: "/smart-router", label: "Models", icon: RouteIcon },
  { path: "/lakebox", label: "Lakebox", icon: BoxIcon },
  { path: "/search", label: "AI Search", icon: SearchIcon },
  { path: "/bus", label: "Zerobus", icon: ServerIcon },
  { path: "/brand", label: "Brand", icon: ShapesIcon },
] as const;

const DockedChatContent = () => (
  <div className="min-h-0 flex-1 overflow-y-auto p-6 sm:p-10">
    <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center gap-6">
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Choose a demo</h1>
        <p className="text-sm text-muted-foreground">
          The chat stays available while you move between app surfaces.
        </p>
      </div>
      <nav className="grid gap-3 sm:grid-cols-2" aria-label="Demo pages">
        {DOCKED_DEMOS.map(({ path, label, icon: Icon }) => (
          <Button
            key={path}
            asChild
            variant="outline"
            className="h-auto min-h-14 justify-start gap-3 px-4 py-3 text-left"
          >
            <Link to={path}>
              <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <span className="font-medium">{label}</span>
            </Link>
          </Button>
        ))}
      </nav>
    </div>
  </div>
);

const Chat = () => {
  const { layout, genieOnly, genieVisualization, genieAvailable } = useChatPreferences();
  const agentThread = useChatThreadQuery("thread");
  const genieThread = useChatThreadQuery("genieThread");
  const directGenie = genieOnly && genieAvailable;
  const thread = directGenie ? genieThread : agentThread;

  if (layout === "sidebar") return <DockedChatContent />;

  return (
    <MastraChat
      key={directGenie ? `genie:${genieVisualization}` : "agent"}
      {...(directGenie
        ? { genieSpace: "default", genieVisualization }
        : { agentId: "support", showModelPicker: true })}
      threadId={thread.threadId}
      onThreadIdChange={thread.onThreadIdChange}
      enableExport
      threadHistoryLeadingActions={<ChatSettingsMenu />}
      threadSidebarHeaderActions={<ChatSettingsMenu />}
      className="min-h-0 flex-1"
    />
  );
};

export default Chat;
