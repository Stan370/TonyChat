"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowRight } from "react-feather";
import UseCaseCard from "./UseCaseCard";
import UseCaseModal from "./UseCaseModal";
import { BUILTIN_AGENTS } from "@/lib/agents";
import { USE_CASE_CATEGORIES, getUseCase, getUseCasesFor, type GalleryCategoryId } from "@/lib/usecases";
import type { UseCase } from "@/lib/types";

interface UseCaseGalleryProps {
  limit?: number;
  initialCategory?: GalleryCategoryId;
  /** Opens this demo on mount (deep link). */
  initialOpenId?: string | null;
  showAllLink?: boolean;
  onCategoryChange?: (category: GalleryCategoryId) => void;
  onOpenChange?: (useCase: UseCase | null) => void;
}

const agentsById = Object.fromEntries(BUILTIN_AGENTS.map(a => [a.id, a]));

/** Interactive Playable Artifact Gallery with category tabs. */
export default function UseCaseGallery({
  limit,
  initialCategory = "featured",
  initialOpenId,
  showAllLink,
  onCategoryChange,
  onOpenChange,
}: UseCaseGalleryProps) {
  const [category, setCategory] = useState<GalleryCategoryId>(initialCategory);
  const [open, setOpen] = useState<UseCase | null>(null);

  useEffect(() => setCategory(initialCategory), [initialCategory]);
  useEffect(() => {
    if (initialOpenId) setOpen(getUseCase(initialOpenId) ?? null);
  }, [initialOpenId]);

  const items = useMemo(() => {
    const all = getUseCasesFor(category);
    return limit ? all.slice(0, limit) : all;
  }, [category, limit]);

  const select = (next: GalleryCategoryId) => {
    setCategory(next);
    onCategoryChange?.(next);
  };
  const openUseCase = (useCase: UseCase | null) => {
    setOpen(useCase);
    onOpenChange?.(useCase);
  };

  return (
    <div>
      <div role="tablist" aria-label="Gallery categories" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {USE_CASE_CATEGORIES.map(c => (
          <button
            key={c.id}
            type="button"
            role="tab"
            aria-selected={category === c.id}
            onClick={() => select(c.id)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm font-medium transition-all duration-300 ${
              category === c.id
                ? "bg-gradient-to-r from-indigo-600 via-fuchsia-500 to-sky-500 text-white shadow-card"
                : "border border-line bg-surface/85 text-muted backdrop-blur-sm hover:-translate-y-0.5 hover:border-sky-400/50 hover:bg-gradient-to-r hover:from-sky-500/15 hover:to-fuchsia-500/15 hover:text-fg"
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {items.map(useCase => (
          <UseCaseCard key={useCase.id} useCase={useCase} agent={agentsById[useCase.agentId]} onOpen={openUseCase} />
        ))}
      </div>

      {showAllLink && (
        <div className="mt-6 flex justify-center">
          <Link
            href={category === "featured" || category === "all" ? "/usecases" : `/usecases?cat=${category}`}
            className="btn-secondary"
          >
            Explore full gallery <ArrowRight size={15} />
          </Link>
        </div>
      )}

      {open && <UseCaseModal useCase={open} agent={agentsById[open.agentId]} onClose={() => openUseCase(null)} />}
    </div>
  );
}
