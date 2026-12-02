"use client";

import { ExternalLink } from "lucide-react";
import { apiUrl } from "@/lib/api";

/**
 * 원문 공고 링크. 누르면 백엔드에 남겨 추천의 근거로 쓴다(상세 열기보다 센 관심).
 * 기록 실패는 무시한다 — 링크 이동을 막지 않는다. keepalive 라 새 탭이 열려도 요청이 끝까지 간다.
 */
export function OriginLink({
  programId,
  href,
  direct,
}: {
  programId: number;
  href: string;
  direct: boolean;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      onClick={() => {
        void fetch(apiUrl(`/programs/${programId}/click`), { method: "POST", keepalive: true }).catch(
          () => undefined,
        );
      }}
      className="bg-brand hover:bg-brand-hover text-on-brand inline-flex h-10 items-center gap-1.5 rounded-md px-4 text-sm font-semibold"
    >
      <ExternalLink size={18} aria-hidden />
      {direct ? "원문 공고 보기" : "원문 목록에서 찾기"}
    </a>
  );
}
