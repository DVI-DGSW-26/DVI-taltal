/**
 * serverApi.ts — 서버 렌더링에서 스크래핑 백엔드를 바로 부른다
 *
 * 공고 목록·상세는 사람마다 다르다(숨김·관심). 로그인 쿠키의 access token 을
 * 붙이고 캐시하지 않는다. 카테고리는 모두 같아서 토큰 없이 캐시한다.
 * next/headers 를 쓰므로 화면(클라이언트) 코드가 함께 불러오는 api.ts 와 나눴다.
 */
import { cookies } from "next/headers";
import { fetchJson, programsPath, serverUrl } from "@/lib/api";
import { ACCESS_COOKIE } from "@/lib/keycloak";
import type { Category, Program, ProgramPage, ProgramQuery } from "@/lib/types";

async function userInit(): Promise<RequestInit> {
  const token = (await cookies()).get(ACCESS_COOKIE)?.value;
  return {
    cache: "no-store",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  };
}

export const serverApi = {
  programs: async (query: Partial<ProgramQuery>): Promise<ProgramPage> =>
    fetchJson<ProgramPage>(serverUrl(programsPath(query)), await userInit()),

  program: async (id: number): Promise<Program> =>
    fetchJson<Program>(serverUrl(`/programs/${id}`), await userInit()),

  categories: (includeInactive = false): Promise<Category[]> =>
    fetchJson<Category[]>(serverUrl(`/categories?include_inactive=${includeInactive}`), {
      next: { revalidate: 600, tags: ["categories"] },
    }),
};
