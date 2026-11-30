import { useKeyDialogStore } from "~/lib/stores/key-dialog-store";
import { ModelKeysDialog } from "./model-keys-dialog";

/** The key dialog the global error handler opens for `AI_KEY_MISSING`. */
export function GlobalModelKeysDialog() {
  const open = useKeyDialogStore((s) => s.open);
  const provider = useKeyDialogStore((s) => s.provider);
  const setOpen = useKeyDialogStore((s) => s.setOpen);

  return (
    <ModelKeysDialog
      open={open}
      onOpenChange={setOpen}
      defaultProvider={provider}
    />
  );
}
