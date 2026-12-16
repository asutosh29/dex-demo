// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  hasOpenModal,
  hasStackedModalAbove,
  isEditableTarget,
  isPasteToSaveActive,
} from "./keyboard";

afterEach(() => {
  document.body.innerHTML = "";
});

describe("isEditableTarget", () => {
  it("returns true for input, textarea, select, contentEditable, and textbox role", () => {
    for (const tag of ["input", "textarea", "select"]) {
      const el = document.createElement(tag);
      expect(isEditableTarget(el)).toBe(true);
    }

    const editable = document.createElement("div");
    editable.setAttribute("contenteditable", "true");
    const child = document.createElement("span");
    editable.appendChild(child);
    expect(isEditableTarget(child)).toBe(true);

    const textbox = document.createElement("div");
    textbox.setAttribute("role", "textbox");
    expect(isEditableTarget(textbox)).toBe(true);
  });

  it("returns false for buttons, links, divs, and null", () => {
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget(document.createElement("button"))).toBe(false);
    expect(isEditableTarget(document.createElement("div"))).toBe(false);
  });
});

describe("hasOpenModal & hasStackedModalAbove", () => {
  it("detects open dialog and alertdialog elements", () => {
    expect(hasOpenModal()).toBe(false);

    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("data-state", "open");
    document.body.appendChild(dialog);

    expect(hasOpenModal()).toBe(true);
    expect(hasStackedModalAbove(dialog)).toBe(false);

    const stacked = document.createElement("div");
    stacked.setAttribute("role", "alertdialog");
    stacked.setAttribute("data-state", "open");
    document.body.appendChild(stacked);

    expect(hasStackedModalAbove(dialog)).toBe(true);
  });
});

describe("isPasteToSaveActive", () => {
  it("is true on gallery and dashboard collection routes, false on chat/settings/home", () => {
    expect(isPasteToSaveActive("/gallery")).toBe(true);
    expect(isPasteToSaveActive("/gallery/col-123")).toBe(true);
    expect(isPasteToSaveActive("/dashboard/col-123")).toBe(true);
    expect(isPasteToSaveActive("/dashboard")).toBe(false);
    expect(isPasteToSaveActive("/chat")).toBe(false);
    expect(isPasteToSaveActive("/chat/thread-1")).toBe(false);
    expect(isPasteToSaveActive("/settings/mcp")).toBe(false);
  });
});
