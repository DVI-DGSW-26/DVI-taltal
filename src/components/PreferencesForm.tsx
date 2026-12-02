"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail, Plus, Save, X } from "lucide-react";
import { Chip, toggle } from "@/components/Filters";
import { clientApi, errorMessage } from "@/lib/api";
import { useCategories, useMe } from "@/lib/hooks";
import { REGION_ORDER, regionLabel } from "@/lib/labels";
import { queryKeys } from "@/lib/query";
import type { Me, PreferencesUpdate, Region } from "@/lib/types";

// 백엔드 검증(422)과 같은 한도
const MAX_KEYWORDS = 20;
const MAX_KEYWORD_LENGTH = 30;

type Toast = { ok: boolean; text: string };

export function PreferencesForm() {
  const { data: me, isLoading, isError, error } = useMe();

  if (isLoading) {
    return <div className="border-edge bg-surface h-96 animate-pulse rounded-xl border" />;
  }
  if (isError || !me) {
    return (
      <div className="border-danger-line bg-danger-soft text-danger-fg rounded-xl border p-6 text-center text-sm">
        관심 설정을 불러오지 못했습니다: {errorMessage(error)}
      </div>
    );
  }
  // 불러온 값으로 한 번만 폼 상태를 만든다
  return <Form me={me} />;
}

function Form({ me }: { me: Me }) {
  const qc = useQueryClient();
  const { data: categories } = useCategories();
  const [form, setForm] = useState<PreferencesUpdate>({
    digest_enabled: me.digest_enabled && me.email !== null,
    categories: me.categories,
    regions: me.regions,
    keywords: me.keywords,
  });
  const [keywordInput, setKeywordInput] = useState("");
  const [toast, setToast] = useState<Toast | null>(null);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  // 목록에서 빠진(비활성) 카테고리도 저장돼 있으면 보여서 뺄 수 있게 한다
  const categoryOptions = useMemo(() => {
    const opts = (categories ?? []).map((c) => ({ code: c.code, label: c.label }));
    const known = new Set(opts.map((o) => o.code));
    for (const code of form.categories) {
      if (!known.has(code)) opts.push({ code, label: code });
    }
    return opts;
  }, [categories, form.categories]);

  const mutation = useMutation({
    mutationFn: (body: PreferencesUpdate) => clientApi.updatePreferences(body),
    onSuccess: (saved) => {
      qc.setQueryData(queryKeys.me(), saved);
      void qc.invalidateQueries({ queryKey: queryKeys.recommended() });
      setToast({ ok: true, text: "저장했습니다." });
    },
    onError: (err) => setToast({ ok: false, text: errorMessage(err) }),
  });

  function addKeyword() {
    const kw = keywordInput.trim();
    if (!kw) return;
    if (kw.length > MAX_KEYWORD_LENGTH) {
      setToast({ ok: false, text: `키워드는 ${MAX_KEYWORD_LENGTH}자까지입니다.` });
      return;
    }
    if (form.keywords.includes(kw)) {
      setKeywordInput("");
      return;
    }
    if (form.keywords.length >= MAX_KEYWORDS) {
      setToast({ ok: false, text: `키워드는 ${MAX_KEYWORDS}개까지입니다.` });
      return;
    }
    setForm({ ...form, keywords: [...form.keywords, kw] });
    setKeywordInput("");
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        mutation.mutate({ ...form, digest_enabled: form.digest_enabled && me.email !== null });
      }}
      className="border-edge bg-surface space-y-6 rounded-xl border p-5"
    >
      <p className="text-fg-muted text-sm">
        고른 지역·카테고리·키워드와 관심(하트) 표시한 공고를 바탕으로 추천합니다.
      </p>

      <section>
        <h2 className="text-fg mb-2 text-sm font-semibold">지역</h2>
        <div className="flex flex-wrap gap-2">
          {REGION_ORDER.map((code) => (
            <Chip
              key={code}
              active={form.regions.includes(code as Region)}
              onClick={() => setForm({ ...form, regions: toggle(form.regions, code) as Region[] })}
            >
              {regionLabel(code)}
            </Chip>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-fg mb-2 text-sm font-semibold">카테고리</h2>
        <div className="flex flex-wrap gap-2">
          {categoryOptions.map(({ code, label }) => (
            <Chip
              key={code}
              active={form.categories.includes(code)}
              onClick={() => setForm({ ...form, categories: toggle(form.categories, code) })}
            >
              {label}
            </Chip>
          ))}
        </div>
      </section>

      <section>
        <h2 className="text-fg mb-2 text-sm font-semibold">
          키워드{" "}
          <span className="text-fg-subtle font-normal">
            ({form.keywords.length}/{MAX_KEYWORDS})
          </span>
        </h2>
        <div className="flex gap-2">
          <input
            type="text"
            value={keywordInput}
            maxLength={MAX_KEYWORD_LENGTH}
            onChange={(e) => setKeywordInput(e.target.value)}
            onKeyDown={(e) => {
              // 한글 조합 중 Enter 는 글자 확정이라 무시한다
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                addKeyword();
              }
            }}
            placeholder="예: 스마트공장"
            aria-label="키워드"
            className="border-line-strong bg-surface text-fg placeholder:text-fg-subtle hover:border-fg-subtle h-10 min-w-0 flex-1 rounded-md border px-3 text-sm"
          />
          <button
            type="button"
            onClick={addKeyword}
            className="border-line-strong text-fg-muted hover:bg-surface-2 hover:text-fg inline-flex h-10 items-center gap-1.5 rounded-md border px-3 text-sm font-medium"
          >
            <Plus size={16} aria-hidden />
            추가
          </button>
        </div>
        {form.keywords.length > 0 && (
          <ul className="mt-2 flex flex-wrap gap-2">
            {form.keywords.map((kw) => (
              <li
                key={kw}
                className="border-brand bg-brand text-on-brand inline-flex items-center gap-1 rounded-full border py-1 pr-1 pl-3 text-sm font-medium"
              >
                {kw}
                <button
                  type="button"
                  aria-label={`${kw} 삭제`}
                  onClick={() =>
                    setForm({ ...form, keywords: form.keywords.filter((k) => k !== kw) })
                  }
                  className="rounded-full p-0.5 hover:bg-black/15"
                >
                  <X size={14} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="border-line space-y-1 border-t pt-5">
        <label
          className={`inline-flex items-center gap-2 text-sm font-semibold ${
            me.email ? "text-fg cursor-pointer" : "text-fg-faint cursor-not-allowed"
          }`}
        >
          <input
            type="checkbox"
            checked={form.digest_enabled}
            disabled={!me.email}
            onChange={(e) => setForm({ ...form, digest_enabled: e.target.checked })}
            className="accent-brand size-4"
          />
          <Mail size={16} aria-hidden />
          매일 추천 메일 받기
        </label>
        <p className="text-fg-muted pl-6 text-sm">
          {me.email
            ? `받는 주소: ${me.email} · 추천이 없는 날은 보내지 않습니다.`
            : "계정에 이메일이 없어 메일을 받을 수 없습니다. 통합 로그인 계정에 이메일을 등록한 뒤 다시 로그인하세요."}
        </p>
      </section>

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={mutation.isPending}
          className="bg-brand text-on-brand disabled:bg-surface-3 disabled:text-fg-faint inline-flex h-10 items-center gap-1.5 rounded-md px-4 text-sm font-semibold disabled:cursor-not-allowed"
        >
          {mutation.isPending ? (
            <Loader2 size={16} aria-hidden className="animate-spin" />
          ) : (
            <Save size={16} aria-hidden />
          )}
          저장
        </button>
      </div>

      <div aria-live="polite" className="fixed right-6 bottom-6 z-[80]">
        {toast && (
          <p
            role={toast.ok ? "status" : "alert"}
            className={`rounded-lg border px-4 py-3 text-sm font-medium shadow-lg ${
              toast.ok
                ? "border-line bg-surface text-fg"
                : "border-danger-line bg-danger-soft text-danger-fg"
            }`}
          >
            {toast.text}
          </p>
        )}
      </div>
    </form>
  );
}
