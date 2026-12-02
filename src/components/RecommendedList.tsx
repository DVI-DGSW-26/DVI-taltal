"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { SlidersHorizontal, Sparkles } from "lucide-react";
import { DetailModal } from "@/components/DetailModal";
import { DigestToggle } from "@/components/DigestToggle";
import { ProgramCard } from "@/components/ProgramCard";
import { ProgramDetailBody } from "@/components/ProgramDetailBody";
import { ProgramListSkeleton } from "@/components/Skeletons";
import { errorMessage } from "@/lib/api";
import { useCategories, useRecommended } from "@/lib/hooks";
import { categoryLabelMap } from "@/lib/labels";
import type { Program } from "@/lib/types";

export function RecommendedList() {
  const { data, isLoading, isError, error } = useRecommended();
  const { data: categories } = useCategories();
  const categoryLabels = useMemo(() => categoryLabelMap(categories), [categories]);
  const [selected, setSelected] = useState<Program | null>(null);

  let content: React.ReactNode;
  if (isLoading) {
    content = <ProgramListSkeleton />;
  } else if (isError) {
    content = (
      <div className="border-danger-line bg-danger-soft text-danger-fg rounded-xl border p-6 text-center text-sm">
        추천을 불러오지 못했습니다: {errorMessage(error)}
      </div>
    );
  } else if (!data || data.length === 0) {
    content = (
      <div className="border-line-strong flex flex-col items-center gap-3 rounded-xl border border-dashed py-16 text-center">
        <Sparkles size={32} aria-hidden className="text-fg-subtle" />
        <p className="text-fg-muted text-sm">하트를 누르거나 관심 설정을 하면 추천이 나옵니다.</p>
        <Link
          href="/preferences"
          className="bg-brand text-on-brand inline-flex h-10 items-center gap-1.5 rounded-md px-4 text-sm font-semibold"
        >
          <SlidersHorizontal size={16} aria-hidden />
          관심 설정하기
        </Link>
      </div>
    );
  } else {
    content = (
      <ul className="grid grid-cols-1 gap-4 @[440px]:grid-cols-2 @[640px]:grid-cols-3">
        {data.map((program) => (
          <ProgramCard
            key={program.id}
            program={program}
            reasons={program.reasons}
            categoryLabels={categoryLabels}
            onOpen={setSelected}
          />
        ))}
      </ul>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-fg-muted text-sm">
          하트·열어 본 공고와 관심 설정을 바탕으로, 마감 전 공고를 추천합니다.
        </p>
        <Link
          href="/preferences"
          className="text-fg-muted hover:bg-surface-2 hover:text-fg inline-flex h-9 items-center gap-1.5 rounded-md px-3 text-sm font-medium"
        >
          <SlidersHorizontal size={16} aria-hidden />
          관심 설정
        </Link>
      </div>
      <DigestToggle />
      {content}
      {selected && (
        <DetailModal onClose={() => setSelected(null)}>
          <ProgramDetailBody
            program={selected}
            categoryLabels={categoryLabels}
            onHidden={() => setSelected(null)}
          />
        </DetailModal>
      )}
    </div>
  );
}
