import "@repo/ui/globals.css";
import App from "./App.tsx";
import { createRoot } from "react-dom/client";
import { scan } from "react-scan";
import { StrictMode } from "react";
import { TRPCProvider } from "~/components/providers/trpc-provider";
import { ThemeProvider } from "~/components/providers/theme-provider";
import { Toaster } from "@repo/ui/components/ui/sonner";
import { TooltipProvider } from "@repo/ui/components/ui/tooltip";
import { ChatProvider } from "./components/providers/chat-provider.tsx";
import { GlobalModelKeysDialog } from "~/components/dashboard/api-keys/global-model-keys-dialog";

if (import.meta.env.DEV) {
  scan({
    enabled: true,
  });
}

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <TRPCProvider>
      <ChatProvider>
        <ThemeProvider defaultTheme="dark" storageKey="vite-ui-theme">
          <TooltipProvider>
            <App />
            <GlobalModelKeysDialog />
            <Toaster />
          </TooltipProvider>
        </ThemeProvider>
      </ChatProvider>
    </TRPCProvider>
  </StrictMode>,
);
