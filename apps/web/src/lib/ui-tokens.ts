/**
 * Shared modern UI surface tokens derived from the /gallery design language.
 * Keeps controls borderless with soft fills in light/dark mode, floating
 * popovers/dialogs with hairline rings, and consistent pill/card geometry.
 */

export const CONTROL_SURFACE =
  "bg-zinc-200/65 hover:bg-zinc-200/95 dark:bg-muted/70 dark:hover:bg-muted transition-colors";

export const CONTROL_PILL =
  "inline-flex items-center justify-center rounded-full h-8 px-3.5 text-[13px] leading-none text-foreground cursor-pointer transition-colors bg-zinc-200/65 hover:bg-zinc-200/95 dark:bg-muted/70 dark:hover:bg-muted";

export const POPOVER_SURFACE =
  "rounded-2xl border-0 ring-1 ring-black/6 dark:ring-white/10 shadow-[0_10px_30px_rgba(0,0,0,0.08)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.45)] bg-popover p-1.5";

export const DIALOG_SURFACE =
  "border-0 rounded-2xl ring-1 ring-black/6 dark:ring-white/10 shadow-2xl bg-popover text-popover-foreground";

export const CARD_SURFACE =
  "rounded-2xl bg-card ring-1 ring-black/6 dark:ring-white/10 shadow-[0_1px_2px_rgba(0,0,0,0.04)] dark:shadow-none";

export const SOFT_SURFACE =
  "rounded-2xl bg-zinc-200/45 hover:bg-zinc-200/75 dark:bg-muted/50 dark:hover:bg-muted/80 transition-colors";

export const TAG_PILL_CLASS =
  "inline-flex items-center rounded-full bg-zinc-200/70 dark:bg-muted px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground";

export const KEYCAP_CLASS =
  "inline-flex h-5 min-w-5 items-center justify-center rounded-[5px] px-1.5 font-sans text-[11px] font-medium leading-none select-none bg-zinc-100 text-zinc-600 border border-zinc-200/90 shadow-[0_1px_0_rgba(0,0,0,0.08)] dark:bg-zinc-800/90 dark:text-zinc-300 dark:border-white/10 dark:shadow-[0_1px_0_rgba(0,0,0,0.45)]";

export const FOOTER_KEYCAP_CLASS =
  "inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] px-1 font-sans text-[10px] font-medium leading-none select-none bg-zinc-200/70 text-muted-foreground dark:bg-muted dark:text-muted-foreground";
