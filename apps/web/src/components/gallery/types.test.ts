import { describe, expect, it } from "vitest";
import { isSafeHttpUrl } from "./types";

describe("isSafeHttpUrl", () => {
  it("allows http and https URLs", () => {
    expect(isSafeHttpUrl("https://example.com/article?id=1")).toBe(true);
    expect(isSafeHttpUrl("http://example.com")).toBe(true);
    expect(isSafeHttpUrl("HTTPS://EXAMPLE.COM/path")).toBe(true);
  });

  it("rejects non-http schemes and invalid inputs", () => {
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("data:text/html,<script>alert(1)</script>")).toBe(
      false,
    );
    expect(isSafeHttpUrl("file:///etc/passwd")).toBe(false);
    expect(isSafeHttpUrl("blob:https://example.com/123")).toBe(false);
    expect(isSafeHttpUrl("not-a-url")).toBe(false);
    expect(isSafeHttpUrl("")).toBe(false);
    expect(isSafeHttpUrl(null)).toBe(false);
    expect(isSafeHttpUrl(undefined)).toBe(false);
  });

  it("rejects URLs matching disallowOrigin to prevent same-origin sandbox escape", () => {
    expect(isSafeHttpUrl("https://dex.app/dashboard", "https://dex.app")).toBe(
      false,
    );
    expect(isSafeHttpUrl("https://example.com/page", "https://dex.app")).toBe(
      true,
    );
  });
});
