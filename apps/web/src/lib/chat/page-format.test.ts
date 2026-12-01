import { describe, expect, it } from "vitest";
import { formatPage, resolveUrl } from "./page-format";

const BASE = "https://marsprogress.com/news/";

describe("resolveUrl", () => {
  it("resolves relative paths against the page", () => {
    expect(resolveUrl("/images/a.jpg", BASE)).toBe(
      "https://marsprogress.com/images/a.jpg",
    );
    expect(resolveUrl("b.jpg", BASE)).toBe(
      "https://marsprogress.com/news/b.jpg",
    );
  });
  it("drops in-page anchors and non-web schemes", () => {
    expect(resolveUrl("#main", BASE)).toBeNull();
    expect(resolveUrl("javascript:alert(1)", BASE)).toBeNull();
    expect(resolveUrl("mailto:a@b.c", BASE)).toBeNull();
  });
});

describe("formatPage", () => {
  it("styles each kind of line instead of dropping it", () => {
    const raw = [
      "[Skip to content](#main)",
      "LIVE[Time on Mars **04:59**](/mars-time/)[Perseverance's day **2,008**](/p/)[Radio delay **13 min**](/d/)",
      "[MARS/PROGRESS](/)",
      "# Every step toward Mars",
      "The latest on **Starship** and every [mission](/missions/) heading for the Red Planet.",
      "![Rover](/img/rover.jpg)",
      "![One](/a.jpg) ![Two](https://cdn.example.com/b.png)",
      "© 2026 Mars Progress. All rights reserved.",
    ].join("\n");

    const { blocks, footer } = formatPage(raw, BASE);

    expect(blocks).toEqual([
      { kind: "note", text: "LIVE" },
      {
        kind: "links",
        links: [
          {
            text: "Time on Mars 04:59",
            href: "https://marsprogress.com/mars-time/",
          },
          {
            text: "Perseverance's day 2,008",
            href: "https://marsprogress.com/p/",
          },
          { text: "Radio delay 13 min", href: "https://marsprogress.com/d/" },
          { text: "MARS/PROGRESS", href: "https://marsprogress.com/" },
        ],
      },
      {
        kind: "markdown",
        text: "# Every step toward Mars\nThe latest on **Starship** and every [mission](https://marsprogress.com/missions/) heading for the Red Planet.",
      },
      {
        kind: "images",
        images: [
          { alt: "Rover", src: "https://marsprogress.com/img/rover.jpg" },
          { alt: "One", src: "https://marsprogress.com/a.jpg" },
          { alt: "Two", src: "https://cdn.example.com/b.png" },
        ],
      },
    ]);
    expect(footer).toEqual(["© 2026 Mars Progress. All rights reserved."]);
  });

  it("joins a short link wrapped across lines back onto one line", () => {
    const raw =
      "Six rovers so far. [See every\nMars rover today](/rovers/) and more.";
    expect(formatPage(raw, BASE).blocks).toEqual([
      {
        kind: "markdown",
        text: "Six rovers so far. [See every Mars rover today](https://marsprogress.com/rovers/) and more.",
      },
    ]);
  });

  it("strips a lone link ending left by a split link", () => {
    const raw =
      "Six rovers have driven on Mars since 1997.Every Mars rover](/rovers/) is listed on the full page today.";
    expect(formatPage(raw, BASE).blocks).toEqual([
      {
        kind: "markdown",
        text: "Six rovers have driven on Mars since 1997.Every Mars rover is listed on the full page today.",
      },
    ]);
  });
});
