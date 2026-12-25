import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Shared Live Artifact",
  description: "Run and remix interactive HTML & SVG artifacts shared from TonyChat — zero database, sandboxed preview.",
};

export default function ArtifactLayout({ children }: { children: React.ReactNode }) {
  return children;
}
