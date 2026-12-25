import { Metadata } from "next";

const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://tony-chat-nine.vercel.app").replace(/\/+$/, "");

const defaultMetadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "TonyChat — Lightweight BYOK AI Agent & Live Artifact Studio",
    template: "%s | TonyChat",
  },
  description:
    "Open-source, bring-your-own-key AI workspace with zero database in guest mode (optional cloud sync; API keys stay local). Chat with Claude, GPT-6, Gemini 4, DeepSeek, Groq, OpenRouter, or local Ollama with live interactive HTML/SVG previews.",
  keywords: [
    "TonyChat",
    "BYOK AI chat",
    "open source AI workspace",
    "live artifacts",
    "Claude",
    "GPT-6",
    "Gemini 4",
    "DeepSeek",
    "OpenRouter",
    "Ollama",
  ],
  authors: [{ name: "TonyChat Contributors" }],
  creator: "TonyChat",
  publisher: "TonyChat",
  robots: "index, follow",
  openGraph: {
    type: "website",
    locale: "en_US",
    url: SITE_URL,
    siteName: "TonyChat",
    title: "TonyChat — Lightweight BYOK AI Agent & Live Artifact Studio",
    description:
      "Open-source, zero-trust BYOK AI workspace with zero database in guest mode (optional cloud sync), instant playable HTML/SVG artifacts, and free-tier model support.",
    images: [
      {
        url: "/og-cover.jpg",
        width: 1200,
        height: 630,
        alt: "TonyChat workspace preview",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "TonyChat — Lightweight BYOK AI Agent & Live Artifact Studio",
    description:
      "Open-source, zero-trust BYOK AI workspace with zero database in guest mode (optional cloud sync), live playable artifacts, and free-tier model support.",
    images: ["/og-cover.jpg"],
  },
};

export default defaultMetadata;
