import { toast } from "@repo/ui/components/ui/sonner";
import { resolveGlobalError, type GlobalErrorMeta } from "~/lib/errors";
import { useKeyDialogStore } from "~/lib/stores/key-dialog-store";

declare module "@tanstack/react-query" {
  interface Register {
    queryMeta: GlobalErrorMeta;
    mutationMeta: GlobalErrorMeta;
  }
}

/**
 * Shows a failed call once, app-wide: a toast, or the key dialog for a
 * provider with no stored key. Calls opt out with `meta.skipGlobalError`.
 */
export function handleGlobalError(
  error: unknown,
  meta?: GlobalErrorMeta,
): void {
  const action = resolveGlobalError(error, meta);
  switch (action.type) {
    case "toast":
      toast.error(action.message);
      break;
    case "key-dialog":
      useKeyDialogStore.getState().openFor(action.provider);
      break;
  }
}
