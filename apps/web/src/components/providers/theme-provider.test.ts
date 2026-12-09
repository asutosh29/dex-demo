import { describe, expect, it } from "vitest";
import { resolveIsDarkTheme } from "./theme-provider";

describe("resolveIsDarkTheme", () => {
  it("returns true for dark and darkmatter regardless of system preference", () => {
    expect(resolveIsDarkTheme("dark", false)).toBe(true);
    expect(resolveIsDarkTheme("dark", true)).toBe(true);
    expect(resolveIsDarkTheme("darkmatter", false)).toBe(true);
    expect(resolveIsDarkTheme("darkmatter", true)).toBe(true);
  });

  it("returns false for light regardless of system preference", () => {
    expect(resolveIsDarkTheme("light", false)).toBe(false);
    expect(resolveIsDarkTheme("light", true)).toBe(false);
  });

  it("follows systemPrefersDark when theme is system", () => {
    expect(resolveIsDarkTheme("system", true)).toBe(true);
    expect(resolveIsDarkTheme("system", false)).toBe(false);
  });
});
