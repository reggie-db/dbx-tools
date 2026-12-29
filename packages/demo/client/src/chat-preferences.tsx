import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  usePluginClientConfig,
} from "@databricks/appkit-ui/react";
import {
  AUTH_GATE_PLUGIN_NAME,
  getAuthStatus,
  resolveAuthGateBasePath,
} from "@dbx-tools/shared-auth";
import type { GenieVisualizationMode } from "@dbx-tools/shared-mastra";
import { useStoredState, type ActivityPresentation } from "@dbx-tools/ui/react";
import { GenieLauncherIcon } from "@dbx-tools/ui-mastra/react";
import {
  BarChart3Icon,
  ImageIcon,
  MessageSquareIcon,
  PanelRightIcon,
  SettingsIcon,
} from "lucide-react";
import { createContext, type ReactNode, useContext, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export type DemoChatLayout = "page" | "sidebar";

interface ChatPreferences {
  layout: DemoChatLayout;
  setLayout: (layout: DemoChatLayout) => void;
  genieOnly: boolean;
  setGenieOnly: (enabled: boolean) => void;
  genieVisualization: GenieVisualizationMode;
  setGenieVisualization: (mode: GenieVisualizationMode) => void;
  genieAvailable: boolean;
  activityPresentation: ActivityPresentation;
  setActivityPresentation: (presentation: ActivityPresentation) => void;
}

const ChatPreferencesContext = createContext<ChatPreferences | null>(null);
const CHAT_LAYOUT_STORAGE_KEY = "demo-chat-layout";
const GENIE_ONLY_STORAGE_KEY = "demo-genie-only";
const GENIE_VISUALIZATION_STORAGE_KEY = "demo-genie-visualization";
const ACTIVITY_PRESENTATION_STORAGE_KEY = "demo-activity-presentation";
const ACTIVITY_PRESENTATIONS = [
  { value: "compact", label: "Compact" },
  { value: "expanded", label: "Expanded" },
] as const satisfies ReadonlyArray<{ value: ActivityPresentation; label: string }>;
/** Read current activity density, falling back for removed stored choices. */
export const parseActivityPresentation = (value: string): ActivityPresentation =>
  value === "expanded" ? value : "compact";

const parseLayout = (value: string): DemoChatLayout => (value === "sidebar" ? "sidebar" : "page");
const parseBoolean = (value: string): boolean => value === "1";
const serializeBoolean = (value: boolean): string => (value ? "1" : "0");
const parseGenieVisualization = (value: string): GenieVisualizationMode =>
  value === "image" ? "image" : "appkit";

export const ChatPreferencesProvider = ({ children }: { children: ReactNode }) => {
  const [activityPresentation, setActivityPresentation] = useStoredState<ActivityPresentation>(
    ACTIVITY_PRESENTATION_STORAGE_KEY,
    "compact",
    { parse: parseActivityPresentation },
  );
  const [layout, setLayout] = useStoredState<DemoChatLayout>(CHAT_LAYOUT_STORAGE_KEY, "page", {
    parse: parseLayout,
  });
  const [genieOnly, setGenieOnly] = useStoredState(GENIE_ONLY_STORAGE_KEY, false, {
    parse: parseBoolean,
    serialize: serializeBoolean,
  });
  const [genieVisualization, setGenieVisualization] = useStoredState<GenieVisualizationMode>(
    GENIE_VISUALIZATION_STORAGE_KEY,
    "appkit",
    {
      parse: parseGenieVisualization,
    },
  );
  const authGateBasePath = resolveAuthGateBasePath(
    usePluginClientConfig<unknown>(AUTH_GATE_PLUGIN_NAME),
  );
  const [genieAvailable, setGenieAvailable] = useState(!authGateBasePath);

  useEffect(() => {
    if (!authGateBasePath) {
      setGenieAvailable(true);
      return;
    }
    let cancelled = false;
    void getAuthStatus(authGateBasePath)
      .then((status) => {
        if (cancelled) return;
        const available = !status.enabled;
        setGenieAvailable(available);
        if (!available) setGenieOnly(false);
      })
      .catch(() => {
        if (cancelled) return;
        setGenieAvailable(false);
        setGenieOnly(false);
      });
    return () => {
      cancelled = true;
    };
  }, [authGateBasePath, setGenieOnly]);

  return (
    <ChatPreferencesContext.Provider
      value={{
        layout,
        setLayout,
        genieOnly,
        setGenieOnly,
        genieVisualization,
        setGenieVisualization,
        genieAvailable,
        activityPresentation,
        setActivityPresentation,
      }}
    >
      {children}
    </ChatPreferencesContext.Provider>
  );
};

export const useChatPreferences = (): ChatPreferences => {
  const preferences = useContext(ChatPreferencesContext);
  if (!preferences) {
    throw new Error("useChatPreferences must be used within ChatPreferencesProvider");
  }
  return preferences;
};

const ActivityPresentationOptions = () => {
  const { activityPresentation, setActivityPresentation } = useChatPreferences();
  return (
    <>
      <DropdownMenuLabel className="text-xs">Activity display</DropdownMenuLabel>
      <DropdownMenuRadioGroup
        value={activityPresentation}
        onValueChange={(value) => setActivityPresentation(parseActivityPresentation(value))}
      >
        {ACTIVITY_PRESENTATIONS.map(({ value, label }) => (
          <DropdownMenuRadioItem key={value} value={value}>
            {label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  );
};

export const ActivityPresentationMenu = () => (
  <DropdownMenu>
    <DropdownMenuTrigger asChild>
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="size-11 shrink-0"
        aria-label="Activity display"
        title="Activity display"
      >
        <SettingsIcon className="size-4" aria-hidden />
      </Button>
    </DropdownMenuTrigger>
    <DropdownMenuContent align="end">
      <ActivityPresentationOptions />
    </DropdownMenuContent>
  </DropdownMenu>
);

export const ChatSettingsMenu = () => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const {
    layout,
    setLayout,
    genieOnly,
    setGenieOnly,
    genieVisualization,
    setGenieVisualization,
    genieAvailable,
  } = useChatPreferences();
  const [open, setOpen] = useState(false);

  const preserveSelection = (event: Event) => {
    event.preventDefault();
    window.setTimeout(() => setOpen(true), 0);
  };

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-8"
          aria-label="Chat settings"
          title="Chat settings"
        >
          <SettingsIcon className="size-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="max-h-[calc(100dvh-1rem)] w-52 max-w-[calc(100vw-1rem)] overflow-y-auto"
      >
        <DropdownMenuLabel className="text-xs">Chat layout</DropdownMenuLabel>
        <DropdownMenuRadioGroup
          value={layout}
          onValueChange={(value) => {
            if (value !== "page" && value !== "sidebar") return;
            setLayout(value);
            if (value === "page" && pathname !== "/chat") void navigate("/chat");
            window.setTimeout(() => setOpen(true), 0);
          }}
        >
          <DropdownMenuRadioItem value="page" onSelect={preserveSelection}>
            <MessageSquareIcon className="size-4" aria-hidden />
            Full-page chat
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="sidebar" onSelect={preserveSelection}>
            <PanelRightIcon className="size-4" aria-hidden />
            Side panel
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <ActivityPresentationOptions />
        {genieAvailable ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              checked={genieOnly}
              onCheckedChange={(checked) => {
                setGenieOnly(checked === true);
                window.setTimeout(() => setOpen(true), 0);
              }}
              onSelect={preserveSelection}
            >
              <GenieLauncherIcon className="size-4" />
              Genie only
            </DropdownMenuCheckboxItem>
            {genieOnly ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs">Genie presentation</DropdownMenuLabel>
                <DropdownMenuRadioGroup
                  value={genieVisualization}
                  onValueChange={(value) => {
                    if (value !== "appkit" && value !== "image") return;
                    setGenieVisualization(value);
                    window.setTimeout(() => setOpen(true), 0);
                  }}
                >
                  <DropdownMenuRadioItem value="appkit" onSelect={preserveSelection}>
                    <BarChart3Icon className="size-4" aria-hidden />
                    AppKit chart
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="image" onSelect={preserveSelection}>
                    <ImageIcon className="size-4" aria-hidden />
                    Genie image
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </>
            ) : null}
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};
