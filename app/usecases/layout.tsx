import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Interactive Gallery",
  description: "Playable AI-built dashboards, web tools, visual code debuggers and browser games you can run with zero API key and remix in 1 click.",
};

export default function UseCasesLayout({ children }: { children: React.ReactNode }) {
  return children;
}
