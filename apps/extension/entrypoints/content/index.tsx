import ReactDOM from "react-dom/client";
import App from "./App.tsx";
import "@repo/ui/globals.css";
import { useAuthStore } from "@/lib/stores/auth-store.ts";
import { useCollectionStore } from "@/lib/stores/collection-store.ts";
import { ThemeProvider } from "@/components/providers/theme-provider.tsx";

const SHADOW_HOST_NAME = "wxt-dex-content-script";

function refreshExtensionData() {
  browser.runtime.sendMessage({ type: "GET_SESSION" }, (response) => {
    if (response?.ok && response.data?.user) {
      useAuthStore.getState().setUser(response.data.user);

      browser.runtime.sendMessage({ type: "GET_COLLECTIONS" }, (colRes) => {
        if (colRes?.ok && Array.isArray(colRes.data)) {
          useCollectionStore.getState().setCollections(colRes.data);
        } else if (colRes?.error) {
          useCollectionStore.getState().setError(colRes.error);
        }
      });

      browser.runtime.sendMessage({ type: "GET_SUBCOLLECTIONS" }, (subRes) => {
        if (subRes?.ok && Array.isArray(subRes.data)) {
          useCollectionStore.getState().setSubCollections(subRes.data);
        }
      });
    } else {
      useAuthStore.getState().setUser(null);
      useCollectionStore.getState().setError(null);
    }
  });
}

export default defineContentScript({
  matches: ["*://*/*"],
  cssInjectionMode: "ui",

  async main(ctx) {
    if (!document.getElementById("wxt-google-fonts")) {
      // loading the fonts in the main document to ensure they are available in the shadow DOM
      const link = document.createElement("link");
      link.id = "wxt-google-fonts";
      link.rel = "stylesheet";
      link.href =
        "https://fonts.googleapis.com/css2?family=DM+Sans:ital,opsz,wght@0,9..40,100..1000;1,9..40,100..1000&family=Playfair+Display:ital,wght@0,400..900;1,400..900&display=swap";
      document.head.appendChild(link);
    }

    const ui = await createShadowRootUi(ctx, {
      name: SHADOW_HOST_NAME,
      position: "overlay",
      mode: "open",
      anchor: "body",
      append: "first",
      onMount: (container) => {
        const wrapper = document.createElement("div");
        wrapper.id = "shadow-root-wrapper";
        wrapper.style.fontFamily =
          '"DM Sans", -apple-system, "system-ui", sans-serif';
        container.append(wrapper);

        const root = ReactDOM.createRoot(wrapper);
        root.render(
          <ThemeProvider
            defaultTheme="dark"
            rootElement={container as HTMLElement}
          >
            <App />
          </ThemeProvider>,
        );
        return { root, wrapper };
      },
      onRemove: (elements) => {
        elements?.root.unmount();
        elements?.wrapper.remove();
      },
    });

    // Warm auth & collections once on page load
    refreshExtensionData();

    let mounted = false;

    const mountUI = () => {
      if (mounted) return;
      // Re-sync session, collections & subcollections every time the user opens the overlay
      refreshExtensionData();
      ui.mount();
      mounted = true;
    };

    const unmountUI = () => {
      if (!mounted) return;
      ui.remove();
      mounted = false;
    };

    browser.runtime.onMessage.addListener((event) => {
      if (event.type === "MOUNT_UI") {
        if (mounted) {
          unmountUI();
        } else {
          mountUI();
        }
      }
    });

    // Close on Escape
    window.addEventListener("keydown", (event) => {
      if (mounted && event.key === "Escape") {
        unmountUI();
      }
    });

    // Close when clicking outside the Shadow DOM overlay
    window.addEventListener(
      "pointerdown",
      (event) => {
        if (!mounted) return;
        const path = event.composedPath();
        const clickedInside = path.some(
          (node) =>
            node instanceof HTMLElement &&
            node.tagName.toLowerCase() === SHADOW_HOST_NAME,
        );
        if (!clickedInside) {
          unmountUI();
        }
      },
      { capture: true },
    );

    window.addEventListener("toggle-ui", () => {
      if (mounted) {
        unmountUI();
      } else {
        mountUI();
      }
    });
  },
});
