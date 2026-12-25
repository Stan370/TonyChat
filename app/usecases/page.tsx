"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { GitPullRequest } from "react-feather";
import CommunitySubmitModal from "../components/community/CommunitySubmitModal";
import UseCaseGallery from "../components/usecases/UseCaseGallery";
import { USE_CASE_CATEGORIES, USE_CASES, type GalleryCategoryId } from "@/lib/usecases";

export default function UseCasesPage() {
  return (
    <Suspense fallback={<div className="h-full bg-canvas" />}>
      <GalleryContent />
    </Suspense>
  );
}

function GalleryContent() {
  const router = useRouter();
  const params = useSearchParams();
  const requested = params.get("cat");
  const category: GalleryCategoryId = USE_CASE_CATEGORIES.some(c => c.id === requested)
    ? (requested as GalleryCategoryId)
    : "all";
  const openId = params.get("u");
  const [showSubmit, setShowSubmit] = useState(false);

  const setQuery = (next: { cat?: string; u?: string | null }) => {
    const search = new URLSearchParams(params.toString());
    if (next.cat !== undefined) {
      if (next.cat === "all") search.delete("cat");
      else search.set("cat", next.cat);
    }
    if (next.u !== undefined) {
      if (next.u) search.set("u", next.u);
      else search.delete("u");
    }
    const query = search.toString();
    router.replace(query ? `/usecases?${query}` : "/usecases", { scroll: false });
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Interactive gallery</h1>
            <p className="mt-1 max-w-2xl text-muted">
              {USE_CASES.length} live apps, dashboards, debuggers &amp; games you can run right now with zero API key — then rebuild or remix the source in
              chat. Looking for prompt-only specialists?{" "}
              <Link href="/store" className="font-medium text-accent hover:underline">
                Browse Agents →
              </Link>
            </p>
          </div>
          <button type="button" onClick={() => setShowSubmit(true)} className="btn-secondary shrink-0 self-start whitespace-nowrap sm:self-auto">
            <GitPullRequest size={15} /> Submit demo
          </button>
        </header>
        <UseCaseGallery
          initialCategory={category}
          initialOpenId={openId}
          onCategoryChange={c => setQuery({ cat: c })}
          onOpenChange={u => setQuery({ u: u?.id ?? null })}
        />
        {showSubmit && <CommunitySubmitModal initialKind="usecase" onClose={() => setShowSubmit(false)} />}
      </div>
    </div>
  );
}
