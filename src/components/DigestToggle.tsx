"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail } from "lucide-react";
import { useState } from "react";
import { clientApi, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/hooks";
import { queryKeys } from "@/lib/query";
import type { Me } from "@/lib/types";

/**
 * 매일 추천 메일 받기 — 누르는 즉시 저장한다(추천 화면용).
 * 관심 설정 화면에도 같은 항목이 있다(그쪽은 다른 설정과 함께 '저장').
 */
export function DigestToggle() {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const mutation = useMutation({
    mutationFn: (enabled: boolean) =>
      clientApi.updatePreferences({
        digest_enabled: enabled,
        categories: me?.categories ?? [],
        regions: me?.regions ?? [],
        keywords: me?.keywords ?? [],
      }),
    onSuccess: (next: Me) => {
      setError(null);
      qc.setQueryData(queryKeys.me(), next);
    },
    onError: (err) => setError(errorMessage(err)),
  });

  if (!me) return null;
  const disabled = !me.email || mutation.isPending;
  return (
    <div className="border-line bg-surface flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border px-4 py-3">
      <label
        className={`inline-flex items-center gap-2 text-sm font-semibold ${
          me.email ? "text-fg cursor-pointer" : "text-fg-faint cursor-not-allowed"
        }`}
      >
        <input
          type="checkbox"
          checked={me.digest_enabled}
          disabled={disabled}
          onChange={(e) => mutation.mutate(e.target.checked)}
          className="accent-brand size-4"
        />
        {mutation.isPending ? (
          <Loader2 size={16} aria-hidden className="animate-spin" />
        ) : (
          <Mail size={16} aria-hidden />
        )}
        매일 추천 메일 받기
      </label>
      <span className="text-fg-muted text-sm">
        {me.email
          ? `${me.email} · 추천이 없는 날은 보내지 않습니다.`
          : "계정에 이메일이 없어 메일을 받을 수 없습니다."}
      </span>
      {error && (
        <span role="alert" className="text-danger-fg text-sm">
          {error}
        </span>
      )}
    </div>
  );
}
