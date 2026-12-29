import { AuthGate } from "@dbx-tools/ui/auth/react";
import { ErrorBoundary } from "@dbx-tools/ui/react";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "./theme.tsx";
import "./index.css";

const App = lazy(() => import("./App.tsx"));
const externallyGatedLocalDemo = ["127.0.0.1", "localhost"].includes(window.location.hostname);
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
