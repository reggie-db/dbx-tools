import { AuthGate } from "@dbx-tools/ui/auth/react";
import { ErrorBoundary } from "@dbx-tools/ui/react";
import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

const App = lazy(() => import("./App.tsx"));

// `AuthGate` fronts the app when the server's tunnel auth gate is active. It
// renders the lazy app immediately when authentication is not configured or a
// session already exists, so unauthenticated visitors do not download the
// feature UI and its chart/card/search dependencies.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <AuthGate title="dbx-tools demo" description="Sign in with your email to continue.">
        <Suspense
          fallback={
            <div className="flex h-dvh items-center justify-center text-sm text-muted-foreground">
              Loading application...
            </div>
          }
        >
          <App />
        </Suspense>
      </AuthGate>
    </ErrorBoundary>
  </StrictMode>,
);
