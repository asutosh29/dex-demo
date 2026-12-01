import { create } from "zustand";
import type { AiProvider } from "@repo/server/models";

/** The app-wide "add model key" dialog, opened when a provider has no key. */
interface KeyDialogStore {
  open: boolean;
  provider: AiProvider | null;
  openFor: (provider: AiProvider) => void;
  /** Opens the dialog without a preselected provider. */
  openAny: () => void;
  setOpen: (open: boolean) => void;
}

export const useKeyDialogStore = create<KeyDialogStore>()((set) => ({
  open: false,
  provider: null,
  openFor: (provider) => set({ open: true, provider }),
  openAny: () => set({ open: true, provider: null }),
  setOpen: (open) => set({ open }),
}));
