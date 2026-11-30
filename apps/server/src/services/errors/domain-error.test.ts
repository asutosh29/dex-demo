import { describe, expect, expectTypeOf, it } from "vitest";
import { DomainError, isDomainError } from "~/services/errors";

describe("isDomainError", () => {
  const forbidden = new DomainError("forbidden", "FORBIDDEN", "Nope", {
    details: { action: "collection:update" },
  });

  it("recognises any domain error without a code", () => {
    expect(isDomainError(forbidden)).toBe(true);
  });

  it("matches only the given code", () => {
    expect(isDomainError(forbidden, "FORBIDDEN")).toBe(true);
    expect(isDomainError(forbidden, "COLLECTION_NOT_FOUND")).toBe(false);
  });

  it("rejects plain errors and non-errors", () => {
    expect(isDomainError(new Error("FORBIDDEN"))).toBe(false);
    expect(isDomainError({ kind: "forbidden", code: "FORBIDDEN" })).toBe(false);
    expect(isDomainError(undefined)).toBe(false);
  });

  it("narrows to the code's typed details", () => {
    const error: unknown = forbidden;
    if (isDomainError(error, "FORBIDDEN")) {
      expectTypeOf(error.code).toEqualTypeOf<"FORBIDDEN">();
      expectTypeOf(error.details.action).toBeString();
      expect(error.details).toEqual({ action: "collection:update" });
    } else {
      expect.fail("expected a FORBIDDEN domain error");
    }
  });
});

describe("DomainError", () => {
  it("carries kind, code, a safe message and the cause", () => {
    const cause = new Error("connection reset");
    const error = new DomainError(
      "not_found",
      "COLLECTION_NOT_FOUND",
      "Collection not found",
      { details: { collectionId: "c1" }, cause },
    );

    expect(error).toBeInstanceOf(Error);
    expect(error).toMatchObject({
      name: "DomainError",
      kind: "not_found",
      code: "COLLECTION_NOT_FOUND",
      message: "Collection not found",
      details: { collectionId: "c1" },
      cause,
    });
  });

  it("requires details only for codes that carry them", () => {
    // @ts-expect-error FORBIDDEN carries the denied action
    void new DomainError("forbidden", "FORBIDDEN", "Nope");
    // @ts-expect-error unknown codes are rejected
    void new DomainError("invalid", "NOT_A_CODE", "Nope");
    const invalid = new DomainError("invalid", "INVALID_INPUT", "Bad input");
    expect(invalid.details).toBeUndefined();
  });
});
