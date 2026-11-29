import { describe, expect, it } from "vitest";
import { auth, testOnlyPlugins } from "./auth";

const pluginIds = (plugins: { id: string }[] = []) => plugins.map((p) => p.id);

describe("testUtils plugin gating", () => {
  it.each(["production", "development", "", undefined])(
    "is not enabled when NODE_ENV is %j",
    (nodeEnv) => {
      expect(pluginIds(testOnlyPlugins(nodeEnv))).toEqual([]);
    },
  );

  it("is enabled only when NODE_ENV is test", () => {
    expect(pluginIds(testOnlyPlugins("test"))).toEqual(["test-utils"]);
  });

  it("is wired into the auth instance under the test runner", () => {
    expect(pluginIds(auth.options.plugins)).toContain("test-utils");
  });
});
