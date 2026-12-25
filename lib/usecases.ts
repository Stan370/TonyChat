import type { UseCase, UseCaseCategory } from "@/lib/types";
import { parseCommunityUseCases } from "@/lib/community";
import communityUseCasesJson from "@/data/community-usecases.json";

export type GalleryCategoryId = "featured" | "all" | UseCaseCategory;

export const USE_CASE_CATEGORIES: { id: GalleryCategoryId; label: string }[] = [
  { id: "featured", label: "Featured" },
  { id: "all", label: "All demos" },
  { id: "websites", label: "Web apps & tools" },
  { id: "business", label: "Data & analytics" },
  { id: "coding", label: "Coding & debug" },
  { id: "games", label: "Games" },
];

const SAMPLE_SALES_CSV = `month,product,region,units,revenue
2026-01,Aurora Lamp,North,120,7200
2026-01,Aurora Lamp,South,95,5700
2026-01,Nimbus Speaker,North,80,9600
2026-01,Nimbus Speaker,South,60,7200
2026-02,Aurora Lamp,North,135,8100
2026-02,Aurora Lamp,South,110,6600
2026-02,Nimbus Speaker,North,92,11040
2026-02,Nimbus Speaker,South,75,9000
2026-03,Aurora Lamp,North,140,8400
2026-03,Aurora Lamp,South,70,4200
2026-03,Nimbus Speaker,North,118,14160
2026-03,Nimbus Speaker,South,96,11520
2026-04,Aurora Lamp,North,150,9000
2026-04,Aurora Lamp,South,82,4920
2026-04,Nimbus Speaker,North,131,15720
2026-04,Nimbus Speaker,South,110,13200`;

/**
 * Interactive Gallery catalog (home page and /usecases, alias /gallery).
 * Every item ships a live, playable artifact in /public/examples that runs with
 * zero API key and can be rebuilt or remixed in 1 click. Pure-text prompt
 * templates live directly on their specialist agents in lib/agents.ts.
 */
const OFFICIAL_USE_CASES: UseCase[] = [
  // ---- Practical tools, dashboards & websites --------------------------------
  {
    id: "sales-csv",
    title: "Analyze a sales CSV",
    description: "Interactive CSV chart dashboard that highlights growth leaders, March dips and lets you paste any CSV.",
    category: "business",
    featured: true,
    emoji: "📈",
    agentId: "data-analyst",
    prompt: "Here's our sales data for January to April. Which product is growing fastest, and what explains the dip in March? Suggest one action.",
    attachments: [{ name: "sales-2026.csv", language: "csv", content: SAMPLE_SALES_CSV }],
    demo: {
      src: "/examples/sites/sales-dashboard.html",
      cover: "/examples/covers/sales-dashboard.jpg",
      remixPrompt: "Add a CSV file drag-and-drop uploader, a region comparison bar chart, and a 'Download filtered CSV' button to this sales dashboard.",
    },
  },
  {
    id: "mortgage-calculator",
    title: "Mortgage calculator",
    description: "Interactive loan calculator with sliders, extra-payment payoff savings and SVG amortization chart.",
    category: "websites",
    featured: true,
    emoji: "🏠",
    agentId: "web-builder",
    prompt:
      "Build a mortgage calculator with sliders for price, down payment, rate, term and extra monthly payments, a monthly payment breakdown donut, " +
      "and an interactive amortization chart drawn with inline SVG.",
    demo: {
      src: "/examples/sites/mortgage.html",
      cover: "/examples/covers/mortgage.jpg",
      remixPrompt: "Add a 'Rent vs. Buy' comparison tab and a refinance break-even calculator to this mortgage app. Keep the charts interactive.",
    },
  },
  {
    id: "code-review",
    title: "Find the bug",
    description: "Interactive visual code diff & step-through debugger that catches edge cases and verifies fixes.",
    category: "coding",
    featured: true,
    emoji: "🐞",
    agentId: "code-mentor",
    prompt:
      "Review this JavaScript function for bugs and edge cases, then show a corrected version:\n\n" +
      "```js\nfunction average(nums) {\n  let total = 0;\n  for (let i = 0; i <= nums.length; i++) total += nums[i];\n  return total / nums.length;\n}\n```",
    demo: {
      src: "/examples/sites/bug-inspector.html",
      cover: "/examples/covers/bug-inspector.jpg",
      remixPrompt: "Add a Python bug preset (mutable default argument) and a word-level inline diff highlight to this visual code debugger.",
    },
  },
  {
    id: "pomodoro",
    title: "Pomodoro focus timer",
    description: "A focus timer with a progress ring, task list and daily summary.",
    category: "websites",
    featured: true,
    emoji: "🍅",
    agentId: "web-builder",
    prompt:
      "Make a Pomodoro timer app with 25/5 minute cycles, a circular progress ring, a task list where I can pick the active task, " +
      "and a summary of today's focus sessions.",
    demo: {
      src: "/examples/sites/pomodoro.html",
      cover: "/examples/covers/pomodoro.jpg",
      remixPrompt: "Add customizable durations, a long break every 4 sessions and a small weekly focus chart to this app.",
    },
  },
  {
    id: "coffee-landing",
    title: "Coffee roastery landing page",
    description: "A warm, modern landing page with beans, subscription plans and a newsletter form.",
    category: "websites",
    featured: true,
    emoji: "☕",
    agentId: "web-builder",
    prompt:
      "Build a landing page for 'Ember & Oak', a specialty coffee roastery: hero section, featured beans with tasting notes, " +
      "subscription plans, testimonials and a newsletter form. Warm, modern design.",
    demo: {
      src: "/examples/sites/coffee.html",
      cover: "/examples/covers/coffee.jpg",
      remixPrompt: "Give this landing page a dark, moody theme and add a 'Visit our cafés' section with opening hours.",
    },
  },

  // ---- Interactive games -----------------------------------------------------
  {
    id: "neon-snake",
    title: "Neon Snake",
    description: "Classic Snake with speed-ups, golden apples, wrap-around walls and swipe controls.",
    category: "games",
    featured: true,
    emoji: "🐍",
    agentId: "game-builder",
    prompt:
      "Build a neon Snake game: the snake speeds up as it grows, golden apples are worth bonus points, walls wrap around, " +
      "and the best score is remembered. Support arrow keys, WASD and swipe gestures.",
    demo: {
      src: "/examples/games/snake.html",
      cover: "/examples/covers/snake.jpg",
      remixPrompt: "Add two power-ups to this Snake game: one that slows time for 5 seconds and one that shrinks the snake. Keep everything else working.",
    },
  },
  {
    id: "block-stacker",
    title: "Block Stacker",
    description: "A falling-blocks puzzle with a ghost piece, next preview, levels and line-clear effects.",
    category: "games",
    featured: true,
    emoji: "🧱",
    agentId: "game-builder",
    prompt:
      "Make a falling-blocks puzzle game in the style of Tetris with a ghost piece, next-piece preview, levels that speed up, " +
      "and line-clear effects. Arrow keys to play, plus on-screen buttons for phones.",
    demo: {
      src: "/examples/games/tetris.html",
      cover: "/examples/covers/tetris.jpg",
      remixPrompt: "Add a hold-piece slot and a combo counter to this game, and make line clears even more satisfying.",
    },
  },
  {
    id: "brick-breaker",
    title: "Brick Breaker",
    description: "Breakout with colorful bricks, particles, lives and mouse, touch or keyboard paddle control.",
    category: "games",
    featured: true,
    emoji: "🧨",
    agentId: "game-builder",
    prompt:
      "Create a Breakout game with colorful bricks, particle bursts when bricks break, 3 lives, a ball that speeds up, " +
      "and paddle control by mouse, touch or arrow keys.",
    demo: {
      src: "/examples/games/breakout.html",
      cover: "/examples/covers/breakout.jpg",
      remixPrompt: "Add power-ups to this Breakout game that drop from broken bricks: multi-ball, a wider paddle and a laser.",
    },
  },
  {
    id: "game-2048",
    title: "2048",
    description: "Slide and merge numbered tiles to reach 2048. Keyboard and swipe, with best score.",
    category: "games",
    emoji: "🔢",
    agentId: "game-builder",
    prompt:
      "Build the 2048 puzzle game with smooth tile animations, current and best score, one undo per move, and swipe support on phones.",
    demo: {
      src: "/examples/games/2048.html",
      cover: "/examples/covers/2048.jpg",
      remixPrompt: "Turn this 2048 game into a 5×5 version and add a 'Zen mode' toggle where the game never ends.",
    },
  },
  {
    id: "flappy",
    title: "Flappy Flyer",
    description: "One-button arcade flying through pipes, with parallax hills and a best score.",
    category: "games",
    emoji: "🐤",
    agentId: "game-builder",
    prompt:
      "Make a Flappy Bird style game with a cute bird drawn on canvas, scrolling pipes, a parallax background, score and best score. " +
      "Tap, click or press Space to flap.",
    demo: {
      src: "/examples/games/flappy.html",
      cover: "/examples/covers/flappy.jpg",
      remixPrompt: "Add a day/night cycle and collectible coins to this game, and show coins on the game-over screen.",
    },
  },
  {
    id: "memory-match",
    title: "Memory Match",
    description: "An emoji pairs game for kids with three difficulty levels, moves and a timer.",
    category: "games",
    emoji: "🃏",
    agentId: "game-builder",
    prompt:
      "Build an emoji memory matching game for kids with 3 difficulty levels, a move counter, a timer, and a celebration when all pairs are found.",
    demo: {
      src: "/examples/games/memory.html",
      cover: "/examples/covers/memory.jpg",
      remixPrompt: "Add a two-player mode to this memory game with turns, a score for each player and a winner screen.",
    },
  },
];

/** Only playable demos (entries with `demo`) appear in the Interactive Gallery. */
export const COMMUNITY_USE_CASES: UseCase[] = parseCommunityUseCases(
  communityUseCasesJson,
  new Set(OFFICIAL_USE_CASES.map(u => u.id)),
).filter(u => Boolean(u.demo));

export const USE_CASES: UseCase[] = [...OFFICIAL_USE_CASES, ...COMMUNITY_USE_CASES];

/** Curated featured order: lead with practical weekly-use interactive tools alongside flagship playable games. */
const FEATURED_ORDER = [
  "sales-csv",
  "mortgage-calculator",
  "code-review",
  "community-saas-pricing-prototype",
  "pomodoro",
  "coffee-landing",
  "neon-snake",
  "block-stacker",
  "brick-breaker",
];

export function getUseCase(id: string): UseCase | undefined {
  return USE_CASES.find(u => u.id === id);
}

export function getPlayableDemosForAgent(agentId: string): UseCase[] {
  return USE_CASES.filter(u => u.agentId === agentId && Boolean(u.demo));
}

export function getUseCasesFor(category: GalleryCategoryId): UseCase[] {
  if (category === "all") {
    return [...USE_CASES].sort((a, b) => {
      const ia = FEATURED_ORDER.indexOf(a.id);
      const ib = FEATURED_ORDER.indexOf(b.id);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
  }
  if (category === "featured") {
    return USE_CASES.filter(u => u.featured).sort((a, b) => {
      const ia = FEATURED_ORDER.indexOf(a.id);
      const ib = FEATURED_ORDER.indexOf(b.id);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });
  }
  return USE_CASES.filter(u => u.category === category);
}
