import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import { ErrorBoundary } from "@/app/ErrorBoundary";
import { Providers } from "@/app/providers";
import { AppRouter } from "@/app/router";
import { E2eUiViewProvider } from "@/shared/lib/ui-view";
import "@/index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ErrorBoundary>
      <Providers>
        {import.meta.env.MODE === "e2e" ? (
          <E2eUiViewProvider>
            <AppRouter />
          </E2eUiViewProvider>
        ) : (
          <AppRouter />
        )}
      </Providers>
    </ErrorBoundary>
  </StrictMode>,
);
