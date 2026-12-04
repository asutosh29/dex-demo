/**
 * The links every new account starts with, already read and summarised so
 * seeding needs no fetching or AI calls. Newest first within each group.
 */

export type SeedLink = {
  url: string;
  title: string;
  tldr: string;
  tags: string[];
  favicon: string | null;
  image: string | null;
};

export const WELCOME_TITLE = "Welcome to Dex";
export const CLASSICS_TITLE = "Internet classics";
export const PICKS_TITLE = "Dex Picks";

/** Saved straight into Welcome to Dex. */
export const WELCOME_LINKS: SeedLink[] = [
  {
    url: "https://heydex.co",
    title: "Dex",
    tldr: "A service that lets you save links, notes, and files in one place, automatically indexing them for easy search and retrieval.",
    tags: [
      "note-taking",
      "file-storage",
      "search",
      "indexing",
      "productivity",
      "cloud",
      "personal-knowledge-base",
    ],
    favicon: "https://heydex.co/logo.svg",
    image: null,
  },
  {
    url: "https://ciechanow.ski/mechanical-watch/",
    title: "Mechanical Watch – Bartosz Ciechanowski",
    tldr: "The article offers an interactive walkthrough of how a mechanical watch works, focusing on the movement’s components such as the mainspring, barrel, and gear train that power the hands. It uses draggable 3D models and sliders to let readers explore each part, explaining the physics behind energy storage and timekeeping without electronics.",
    tags: [
      "mechanical watch",
      "watch movement",
      "mainspring",
      "torsion spring",
      "timekeeping",
      "horology",
      "gear train",
      "interactive",
      "animation",
      "engineering",
    ],
    favicon: "https://ciechanow.ski/favicon.ico",
    image: "https://ciechanow.ski/images/og/watch.png",
  },
  {
    url: "https://www.ted.com/talks/steve_jobs_how_to_live_before_you_die",
    title: "How to live before you die",
    tldr: "In his 2005 Stanford commencement address, Steve Jobs urges graduates to follow their passions, turn setbacks into opportunities, and confront death as a motivator to live fully.",
    tags: [
      "steve jobs",
      "stanford",
      "commencement",
      "motivation",
      "dreams",
      "setbacks",
      "mortality",
      "apple",
      "pixar",
    ],
    favicon: "https://www.ted.com/favicon.ico",
    image:
      "https://pi.tedcdn.com/r/talkstar-photos.s3.amazonaws.com/uploads/912a4076-571a-4d8c-b182-69e7383ceb18/SteveJobs_StanfordUniv-embed.jpg?u%5Br%5D=2&u%5Bs%5D=0.5&u%5Ba%5D=0.8&u%5Bt%5D=0.03&quality=80&c=1050%2C550&w=1050",
  },
  {
    url: "https://waitbutwhy.com/2014/05/life-weeks.html",
    title: "Your Life in Weeks",
    tldr: 'The article presents a visual "Life Calendar" that maps every week of a typical 90-year lifespan, encouraging readers to view each week as a finite, precious resource and balance enjoyment with future planning. It also offers a printable poster to help with regular reflection on how you spend your weeks.',
    tags: [
      "life calendar",
      "weeks",
      "time management",
      "self reflection",
      "productivity",
      "longevity",
      "visualisation",
      "personal development",
      "poster",
    ],
    favicon:
      "https://waitbutwhy.com/wp-content/themes/waitbutwhy/images/favicon.ico",
    image:
      "https://waitbutwhy.com/wp-content/uploads/2014/05/Weeks-block-LIFE-FEATURE1-e1443808396297.png",
  },
];

/** The Internet classics sub-collection, inside Welcome to Dex. */
export const CLASSICS_LINKS: SeedLink[] = [
  {
    url: "https://en.wikipedia.org/wiki/World_Wide_Web",
    title: "World Wide Web - Wikipedia",
    tldr: "The World Wide Web (WWW) is a global hypertext system invented by Tim Berners‑Lee in 1989 at CERN, enabling documents and media to be shared via HTTP and identified by URLs. It relies on HTML for web pages, supports hyperlinks, and underpins billions of users' interaction with the Internet today.",
    tags: [
      "world wide web",
      "hypertext",
      "http",
      "html",
      "tim berners-lee",
      "cern",
      "web browsers",
      "web servers",
      "url",
      "internet",
    ],
    favicon: "https://en.wikipedia.org/static/favicon/wikipedia.ico",
    image:
      "https://thumb.wikimedia.org/wikipedia/commons/thumb/2/21/Chrome_on_Linux.png/1280px-Chrome_on_Linux.png?utm_source=en.wikipedia.org&utm_campaign=index&utm_content=thumbnail",
  },
  {
    url: "https://github.com/torvalds/linux",
    title: "GitHub - torvalds/linux: Linux kernel source tree",
    tldr: "This is the main README for the Linux kernel source tree on GitHub, providing a quick‑start guide, links to extensive documentation, and resources for various contributor roles such as developers, researchers, security experts, and maintainers.",
    tags: [
      "linux",
      "kernel",
      "github",
      "documentation",
      "development",
      "open-source",
      "operating-system",
      "drivers",
      "security",
      "contributions",
    ],
    favicon: "https://github.githubassets.com/favicons/favicon.svg",
    image:
      "https://opengraph.githubassets.com/20530db925991d01d5563dc148962e4aee00a66e8d124294c28339ca27fb2eb4/torvalds/linux",
  },
  {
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
      "autobiography",
      "youtube",
      "official video",
    ],
    favicon: "https://www.youtube.com/s/desktop/83407742/img/favicon_32x32.png",
    image: "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
  },
];

/** Dex Picks, owned by the Dex user and shared with the new account. */
export const PICKS_LINKS: SeedLink[] = [
  {
    url: "https://www.ted.com/talks/elon_musk_the_future_we_re_building_and_boring",
    title: "The future we're building -- and boring",
    tldr: "Elon Musk talks with TED curator Chris Anderson about his new tunnel‑boring project in Los Angeles, updates on Tesla and SpaceX, and his vision for building a future on Mars. The conversation highlights his ambition to reshape transportation and colonize other planets.",
    tags: [
      "elon musk",
      "tunneling",
      "tesla",
      "spacex",
      "mars",
      "ted",
      "transportation",
      "innovation",
      "future",
      "technology",
    ],
    favicon: "https://www.ted.com/favicon.ico",
    image:
      "https://pi.tedcdn.com/r/talkstar-photos.s3.amazonaws.com/uploads/e0bcf2a3-9f82-42b7-aeaf-054d83e84d51/ElonMusk_2017-embed.jpg?u%5Br%5D=2&u%5Bs%5D=0.5&u%5Ba%5D=0.8&u%5Bt%5D=0.03&quality=80&c=1050%2C550&w=1050",
  },
  {
    url: "https://paulgraham.com/greatwork.html",
    title: "How to Do Great Work",
    tldr: "The article outlines a universal recipe for doing great work: pick a field that matches your natural aptitude and deep interest, develop self‑directed projects, and push toward the frontier of knowledge by spotting gaps and pursuing outlier ideas. It emphasizes curiosity, hard work, and the willingness to explore unconventional directions as common traits of high achievers across disciplines.",
    tags: [
      "productivity",
      "ambition",
      "curiosity",
      "self‑directed",
      "learning",
      "frontier",
      "discovery",
      "interdisciplinary",
      "motivation",
      "hardwork",
    ],
    favicon: "http://ycombinator.com/arc/arc.png",
    image: null,
  },
  {
    url: "https://apod.nasa.gov/apod/ap221020.html",
    title: "APOD: 2022 October 20 - Pillars of Creation - NASA Science",
    tldr: "The page presents NASA’s Astronomy Picture of the Day for October 20 2022, featuring a James Webb Space Telescope near‑infrared image of the iconic Pillars of Creation in the Eagle Nebula (M16). It describes the nebula’s star‑forming columns, their distance, and how JWST reveals deeper detail compared to Hubble.",
    tags: [
      "apod",
      "astronomy",
      "jwst",
      "hubble",
      "pillars of creation",
      "eagle nebula",
      "infrared",
      "nebula",
      "nasa",
      "space",
    ],
    favicon:
      "https://science.nasa.gov/wp-content/plugins/nasa-hds-core-setup/assets/favicons/favicon-16x16.png",
    image:
      "https://assets.science.nasa.gov/content/dam/science/cds/apod/apod/2022/october/stsci-pillarsofcreation.png/jcr:content/renditions/cq5dam.web.1280.1280.png",
  },
  {
    url: "https://waitbutwhy.com/2015/01/artificial-intelligence-revolution-1.html",
    title: "The AI Revolution: The Road to Superintelligence",
    tldr: "In Part 1 of “The Road to Superintelligence,” the author argues that artificial intelligence is the single most important issue facing humanity’s future, likening its transformative power to the leap from pre‑industrial societies to the modern era. By comparing today’s AI breakthroughs to historic technological revolutions, the essay underscores the unprecedented scale and urgency of the coming change.",
    tags: [
      "artificial intelligence",
      "superintelligence",
      "future",
      "technology",
      "existential risk",
      "AI impact",
      "rapid change",
      "history",
      "transformation",
    ],
    favicon:
      "https://waitbutwhy.com/wp-content/themes/waitbutwhy/images/favicon.ico",
    image: "https://waitbutwhy.com/wp-content/uploads/2015/01/G1.jpg",
  },
];
