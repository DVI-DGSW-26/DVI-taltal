"use client";

import { useProgramQueryState } from "@/lib/hooks";
import type { SortOrder } from "@/lib/types";

const OPTIONS: { value: SortOrder; label: string }[] = [
  { value: "latest", label: "최근 등록순" },
  { value: "deadline", label: "마감 임박순" },
];

/** 검색 결과 순서. 기본은 최근 등록순(원문 등록일 → 신청 시작일 → 수집일). */
export function SortToggle() {
  const { query, patch } = useProgramQueryState();
  return (
    <div role="group" aria-label="정렬" className="border-line inline-flex rounded-lg border p-0.5">
      {OPTIONS.map((option) => {
        const active = query.sort === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={active}
            onClick={() => {
              if (!active) patch({ sort: option.value });
            }}
            className={`h-8 rounded-md px-3 text-sm font-medium transition-colors ${
              active ? "bg-brand text-on-brand" : "text-fg-muted hover:bg-surface-2 hover:text-fg"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
