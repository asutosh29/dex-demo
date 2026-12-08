import { useEffect, useState } from "react";
import { useAuthStore } from "@/lib/stores/auth-store";
import LoginScreen from "./screens/login-screen";
import CollectionsManager from "./screens/collections-manager";

export default () => {
  const { isLoggedIn } = useAuthStore();
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, []);

  return (
    <div
      onKeyDown={(e) => {
        if (e.key !== "Escape") {
          e.stopPropagation();
        }
      }}
      className="rounded-2xl border-0 ring-1 ring-black/8 dark:ring-white/10 bg-popover/95 backdrop-blur-xl text-popover-foreground shadow-[0_20px_50px_rgba(0,0,0,0.18)] dark:shadow-[0_20px_50px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col"
      style={{
        position: "fixed",
        top: "12px",
        right: "12px",
        width: "340px",
        maxWidth: "calc(100vw - 24px)",
        maxHeight: "calc(100vh - 24px)",
        boxSizing: "border-box",
        zIndex: 2147483647,
        transformOrigin: "top right",
        opacity: entered ? 1 : 0,
        transform: entered
          ? "translateY(0px) scale(1)"
          : "translateY(-4px) scale(0.97)",
        transition:
          "opacity 150ms cubic-bezier(0.23, 1, 0.32, 1), transform 150ms cubic-bezier(0.23, 1, 0.32, 1)",
      }}
    >
      {!isLoggedIn ? <LoginScreen /> : <CollectionsManager />}
    </div>
  );
};
