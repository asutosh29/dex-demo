import { MoveRight, X } from "@repo/ui/icons";
import Logo from "~/assets/logo.svg";

const LoginScreen = () => {
  const handleClose = () => {
    window.dispatchEvent(new CustomEvent("toggle-ui"));
  };

  return (
    <div className="flex flex-col">
      <div className="flex items-center justify-between px-3.5 py-3 border-b border-border/50">
        <div className="flex items-center gap-2">
          <div className="size-6 rounded-lg bg-foreground flex items-center justify-center">
            <img
              src={Logo}
              alt="Dex"
              className="size-3.5 invert-0 dark:invert"
            />
          </div>
          <span className="text-[13.5px] font-semibold tracking-tight text-foreground">
            Dex
          </span>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Close Dex"
          className="size-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-zinc-200/70 dark:hover:bg-muted/80 transition-colors cursor-pointer"
        >
          <X className="size-3.5" strokeWidth={1.75} />
        </button>
      </div>

      <div className="flex flex-col items-center gap-4 px-5 py-7 text-center">
        <h1 className="font-display text-[28px] leading-tight text-foreground">
          Gotta save <br />
          <span className="text-muted-foreground italic">&rsquo;em all</span>
        </h1>
        <button
          type="button"
          onClick={() => {
            browser.runtime.sendMessage({ type: "SIGN_IN" });
          }}
          className="mt-1 w-full inline-flex items-center justify-center gap-2 rounded-full h-9 px-4 text-xs font-medium bg-foreground text-background hover:bg-foreground/90 transition-colors cursor-pointer"
        >
          <span>Sign in to Dex</span>
          <MoveRight className="size-3.5" />
        </button>
      </div>
    </div>
  );
};

export default LoginScreen;
