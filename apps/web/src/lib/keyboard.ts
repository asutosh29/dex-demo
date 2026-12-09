const OPEN_MODAL_SELECTOR =
  '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"]';

/** Returns true if a keyboard event target is inside an editable form control or contenteditable area. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return !!target.closest('[contenteditable="true"], [role="textbox"]');
}

/** Returns true if any open modal dialog or alertdialog is currently rendered. */
export function hasOpenModal(): boolean {
  if (typeof document === "undefined") return false;
  return document.querySelector(OPEN_MODAL_SELECTOR) !== null;
}

/** Returns true if an open modal dialog/alertdialog other than `ownElement` is stacked on top. */
export function hasStackedModalAbove(
  ownElement: HTMLElement | null | undefined,
): boolean {
  if (typeof document === "undefined") return false;
  const modals = document.querySelectorAll(OPEN_MODAL_SELECTOR);
  for (const modal of modals) {
    if (modal !== ownElement) {
      return true;
    }
  }
  return false;
}

/** Routes where global Ctrl/Cmd+V paste-to-save listeners are mounted. */
export function isPasteToSaveActive(pathname: string): boolean {
  return (
    /^\/gallery(\/|$)/.test(pathname) || /^\/dashboard\/[^/]+/.test(pathname)
  );
}
