import type { RecentItem } from "~/pages/dashboard";

/*
 * The "Welcome to Dex" seed links, as Dex actually saved them (title,
 * summary, tags and images from a real save on a local setup). heydex.co
 * has no preview image yet, so its card draws its own.
 */
export type SeedItem = {
  id: string;
  url: string;
  title: string;
  tldr: string;
  tags: string[];
  image: string | null;
  favicon: string | null;
};

export const SEED_COLLECTION = "Welcome to Dex";

export const SEED_ITEMS: SeedItem[] = [
  {
    id: "seed-1",
    url: "https://heydex.co",
    title: "Dex",
    tldr: "A service that lets you save links, notes, and files in one place, automatically indexing them for easy search and retrieval.",
    tags: ["note-taking", "file-storage", "search", "indexing", "productivity"],
    image: null,
    favicon: "https://heydex.co/logo.svg",
  },
  {
    id: "seed-2",
    url: "https://en.wikipedia.org/wiki/World_Wide_Web",
    title: "World Wide Web - Wikipedia",
    tldr: "The World Wide Web (WWW) is a global hypertext system invented by Tim Berners‑Lee in 1989 at CERN, enabling documents and media to be shared via HTTP and identified by URLs. It relies on HTML for web pages, supports hyperlinks, and underpins billions of users' interaction with the Internet today.",
    tags: ["world wide web", "hypertext", "http", "html", "tim berners-lee"],
    image:
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/21/Chrome_on_Linux.png/1280px-Chrome_on_Linux.png?utm_source=en.wikipedia.org&utm_campaign=index&utm_content=thumbnail",
    favicon: "https://en.wikipedia.org/static/favicon/wikipedia.ico",
  },
  {
    id: "seed-3",
    url: "https://ciechanow.ski/mechanical-watch/",
    title: "Mechanical Watch – Bartosz Ciechanowski",
    tldr: "The article offers an interactive walkthrough of how a mechanical watch works, focusing on the movement’s components such as the mainspring, barrel, and gear train that power the hands. It uses draggable 3D models and sliders to let readers explore each part, explaining the physics behind energy storage and timekeeping without electronics.",
    tags: [
      "mechanical watch",
      "watch movement",
      "mainspring",
      "torsion spring",
      "timekeeping",
    ],
    image: "https://ciechanow.ski/images/og/watch.png",
    favicon: "https://ciechanow.ski/favicon.ico",
  },
  {
    id: "seed-4",
    url: "https://www.ted.com/talks/steve_jobs_how_to_live_before_you_die",
    title: "How to live before you die",
    tldr: "In his 2005 Stanford commencement address, Steve Jobs urges graduates to follow their passions, turn setbacks into opportunities, and confront death as a motivator to live fully.",
    tags: ["steve jobs", "stanford", "commencement", "motivation", "dreams"],
    image:
      "https://pi.tedcdn.com/r/talkstar-photos.s3.amazonaws.com/uploads/912a4076-571a-4d8c-b182-69e7383ceb18/SteveJobs_StanfordUniv-embed.jpg?u%5Br%5D=2&u%5Bs%5D=0.5&u%5Ba%5D=0.8&u%5Bt%5D=0.03&quality=80&c=1050%2C550&w=1050",
    favicon: "https://www.ted.com/favicon.ico",
  },
  {
    id: "seed-5",
    url: "https://waitbutwhy.com/2014/05/life-weeks.html",
    title: "Your Life in Weeks",
    tldr: 'The article presents a visual "Life Calendar" that maps every week of a typical 90-year lifespan, encouraging readers to view each week as a finite, precious resource and balance enjoyment with future planning. It also offers a printable poster to help with regular reflection on how you spend your weeks.',
    tags: [
      "life calendar",
      "weeks",
      "time management",
      "self reflection",
      "productivity",
    ],
    image:
      "https://waitbutwhy.com/wp-content/uploads/2014/05/Weeks-block-LIFE-FEATURE1-e1443808396297.png",
    favicon:
      "https://waitbutwhy.com/wp-content/themes/waitbutwhy/images/favicon.ico",
  },
  {
    id: "seed-6",
    url: "https://github.com/torvalds/linux",
    title: "GitHub - torvalds/linux: Linux kernel source tree",
    tldr: "This is the main README for the Linux kernel source tree on GitHub, providing a quick‑start guide, links to extensive documentation, and resources for various contributor roles such as developers, researchers, security experts, and maintainers.",
    tags: ["linux", "kernel", "github", "documentation", "development"],
    image:
      "https://opengraph.githubassets.com/20530db925991d01d5563dc148962e4aee00a66e8d124294c28339ca27fb2eb4/torvalds/linux",
    favicon: "https://github.githubassets.com/favicons/favicon.svg",
  },
  {
    id: "seed-7",
    url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    title:
      "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)",
    tldr: 'The page features the official music video for Rick Astley\'s "Never Gonna Give You Up" and promotes his autobiography. It is hosted on YouTube.',
    tags: [
      "rick astley",
      "never gonna give you up",
      "music video",
      "pop",
      "80s",
    ],
    image: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    favicon: "https://www.youtube.com/s/desktop/83407742/img/favicon_32x32.png",
  },
];

/**
 * What the tour's mock Shift+A save "returns". Nothing is saved for real.
 * Typed like a feed row so the real row component can show it.
 */
export const MOCK_SAVE: RecentItem = {
  id: "mock-save",
  type: "link",
  url: "https://xkcd.com/2347/",
  title: "Dependency",
  tldr: "An xkcd comic about how all of modern digital infrastructure rests on one small open-source project that a single person has been quietly maintaining for years.",
  tags: ["xkcd", "open-source", "dependencies", "infrastructure", "comic"],
  favicon: "https://xkcd.com/s/919f27.ico",
  image: "https://imgs.xkcd.com/comics/dependency_2x.png",
  searchVector: null,
  creatorId: "dex",
  createdAt: new Date(),
  updatedAt: new Date(),
  collectionTitle: SEED_COLLECTION,
};
