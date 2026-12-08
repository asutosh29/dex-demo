import { useAuthStore } from "@/lib/stores/auth-store";
import { X } from "@repo/ui/icons";
import Logo from "~/assets/logo.svg";

const getTimeBasedGreeting = () => {
  const hour = new Date().getHours();

  if (hour < 12 && hour >= 5) {
    return "Good morning";
  } else if (hour >= 12 && hour < 17) {
    return "Good afternoon";
  } else if (hour >= 17 && hour < 21) {
    return "Good evening";
  } else {
    return "Good night";
  }
};

const GreetingHeader = () => {
  const { user } = useAuthStore();
  const firstName = user?.name?.split(" ")[0] || "Guest";

  const handleClose = () => {
    window.dispatchEvent(new CustomEvent("toggle-ui"));
  };

  return (
    <div className="flex items-center justify-between gap-2 px-3.5 py-3 border-b border-border/50">
      <div className="flex items-center gap-2 min-w-0">
        <div className="size-6 rounded-lg bg-foreground flex items-center justify-center shrink-0">
          <img src={Logo} alt="Dex" className="size-3.5 invert-0 dark:invert" />
        </div>
        <p className="text-[13.5px] font-medium tracking-tight text-foreground truncate">
          {getTimeBasedGreeting()},{" "}
          <span className="text-muted-foreground font-normal">{firstName}</span>
        </p>
      </div>

      <button
        type="button"
        onClick={handleClose}
        aria-label="Close Dex"
        title="Close (Esc)"
        className="size-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-zinc-200/70 dark:hover:bg-muted/80 transition-colors cursor-pointer shrink-0"
      >
        <X className="size-3.5" strokeWidth={1.75} />
      </button>
    </div>
  );
};

export { GreetingHeader };
