import { AuthGate } from "@dbx-tools/ui/auth/react";
import { ErrorBoundary } from "@dbx-tools/ui/react";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { PROXY_MOUNT } from "./proxy-mount.ts";
import { ThemeProvider } from "./theme.tsx";
import "./index.css";

const App = lazy(() => import("./App.tsx"));
const externallyGatedLocalDemo =
  ["127.0.0.1", "localhost"].includes(window.location.hostname) || PROXY_MOUNT !== undefined;
const application = (
  <Suspense
    fallback={
      <div className="flex h-dvh items-center justify-center text-sm text-muted-foreground">
        Loading application...
      </div>
    }
  >
    <App />
  </Suspense>
);

// The standalone tunnel gates public traffic; the local dev origin is ungated.
// Other hosts retain the in-app gate for deployed and in-process tunnel traffic.
// A path proxy also serves the dev server, which registers no gate.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <ErrorBoundary>
        {externallyGatedLocalDemo ? (
          application
        ) : (
          <AuthGate title="dbx-tools demo">{application}</AuthGate>
        )}
      </ErrorBoundary>
    </ThemeProvider>
  </StrictMode>,
);
