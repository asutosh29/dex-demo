import { describe, expect, it } from "vitest";
import { summarizePage } from "./page-summary";

describe("summarizePage", () => {
  it("skips nav and link rows and finds the first real paragraph", () => {
    const raw = [
      "[Skip to content](#main)",
      "",
      "LIVE[Time on Mars **04:59**](/mars-time/)[Perseverance's day **2,008**](/missions/perseverance/)[Curiosity's day **5,043**](/missions/curiosity/)",
      "",
      "[MARS/PROGRESS](/)",
      "",
      "# Mars exploration, live",
      "",
      "Track every active **mission** on [Mars](/mars/), from rovers to orbiters, with live data on distance, signal delay and the season.",
    ].join("\n");

    expect(summarizePage(raw)).toEqual({
      title: "Mars exploration, live",
      excerpt:
        "Track every active mission on Mars, from rovers to orbiters, with live data on distance, signal delay and the season.",
    });
  });

  it("strips images and emphasis", () => {
    const raw =
      "![logo](/logo.png) Building effective agents is mostly about **simple, composable** patterns rather than complex frameworks.";
    expect(summarizePage(raw).excerpt).toBe(
      "Building effective agents is mostly about simple, composable patterns rather than complex frameworks.",
    );
  });

  it("prefers real prose over taglines and skips disclaimers", () => {
    const raw = [
      "# Mars Exploration Roadmap",
      "The views expressed in this post are those of the author and do not necessarily reflect official views.",
      "Mars news and mission tracker for the red planet",
      "NASA plans to send its first crewed mission to Mars in the 2030s, building on two decades of robotic exploration.",
    ].join("\n");
    expect(summarizePage(raw).excerpt).toBe(
      "NASA plans to send its first crewed mission to Mars in the 2030s, building on two decades of robotic exploration.",
    );
  });

  it("returns nulls when there is no heading or real text", () => {
    expect(summarizePage("[Home](/) [About](/about) [Blog](/blog)")).toEqual({
      title: null,
      excerpt: null,
    });
  });
});
