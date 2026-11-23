/**
 * keycloak.ts — 통합 로그인 토큰으로 세션을 만들고 갱신한다
 *
 * 행사 아카이브(company-events/lib/keycloak.js)와 같은 방식이다.
 *
 *   taltal_session  서명한 세션        SESSION_MINUTES
 *   taltal_rt       refresh token      Keycloak 이 준 refresh_expires_in
 *
 * refresh token 은 HttpOnly 쿠키에만 두고 경로를 /api/auth/refresh 로 좁힌다.
 * 화면 스크립트가 읽지 못하고, /api 프록시를 거쳐 백엔드로 따라가지도 않는다.
 *
 * ── 갱신을 한 곳에서만 하는 이유 ──────────────────────────────
 * refresh token 은 한 번만 쓸 수 있다. 두 요청이 같은 토큰으로 동시에 갱신하면
 * 하나는 실패하고 세션이 끊긴다. 그래서 갱신은 /api/auth/refresh 에서만 한다.
 * 세션이 끝난 페이지 이동은 proxy 가 그 경로로 보내고, 화면의 API 요청은 401 을
 * 받으면 그 경로를 한 번만 부른다(lib/renew.ts).
 */
import type { NextResponse } from "next/server";
import { AUTH_COOKIE, SESSION_MINUTES, signPayload } from "@/lib/auth";
import { decodeJwt, discover, type TokenClaims } from "@/lib/oidc";

export const REFRESH_COOKIE = "taltal_rt";
export const REFRESH_PATH = "/api/auth/refresh";

/** refresh_expires_in 이 없을 때 쓰는 값 (Keycloak 기본 SSO 세션 길이) */
const DEFAULT_REFRESH_SECONDS = 12 * 3600;

export interface TokenResponse {
  id_token?: string;
  access_token?: string;
  refresh_token?: string;
  refresh_expires_in?: number;
}

const secure = process.env.NODE_ENV === "production";

/**
 * 토큰에서 세션을 만든다. 재직자(realm 역할 employee)가 아니면 오류 문구를 돌려준다.
 * 로그인과 갱신이 같은 기준을 쓰게 한 곳에 둔다 — 갱신 때 역할이 빠졌으면 바로 끊긴다.
 */
export async function sessionFromClaims(
  claims: TokenClaims,
  access: TokenClaims | null,
): Promise<{ value: string } | { error: string }> {
  if (!claims.sub) return { error: "계정 식별자가 없습니다." };

  /* 재직자 확인 — realm 역할은 보통 access token 에 실린다. 둘 다 본다 */
  const realmRoles = [
    ...(claims.realm_access?.roles ?? []),
    ...(access?.realm_access?.roles ?? []),
  ];
  if (!realmRoles.includes("employee")) {
    return { error: "재직 중이며 부서가 배정된 계정만 이용할 수 있습니다. 관리팀에 문의해주세요." };
  }

  /* 사용자 식별은 sub — 예전처럼 전 직원이 같은 쿠키 값을 갖지 않는다 */
  const value = await signPayload({
    sub: claims.sub,
    name: claims.name || claims.preferred_username || "사내 계정",
    email: String(claims.email || "").toLowerCase(),
    exp: Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
  });
  return { value };
}

/** 세션과 refresh token 을 쿠키에 심는다 */
export function setSessionCookies(res: NextResponse, session: string, token: TokenResponse) {
  res.cookies.set(AUTH_COOKIE, session, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge: SESSION_MINUTES * 60,
  });
  if (token.refresh_token) {
    res.cookies.set(REFRESH_COOKIE, token.refresh_token, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: REFRESH_PATH,
      maxAge: Number(token.refresh_expires_in) || DEFAULT_REFRESH_SECONDS,
    });
  }
}

/** 세션과 refresh token 을 지운다 — 갱신 실패·로그아웃 */
export function clearSessionCookies(res: NextResponse) {
  res.cookies.set(AUTH_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, "", { path: REFRESH_PATH, maxAge: 0 });
}

export type RefreshResult =
  | { ok: true; session: string; token: TokenResponse }
  /** 다시 로그인해야 한다 (퇴사·SSO 만료·재사용 탐지·권한 없음). 쿠키를 지운다 */
  | { ok: false; relogin: true }
  /** 통합 로그인 서버에 닿지 못했다. 쿠키는 그대로 둔다 */
  | { ok: false; relogin: false };

/** refresh token 으로 Keycloak 에 갱신한다. /api/auth/refresh 에서만 부른다 */
export async function refreshSession(refreshToken: string | undefined): Promise<RefreshResult> {
  if (!refreshToken) return { ok: false, relogin: true };

  const issuer = process.env.OIDC_ISSUER ?? "";
  const clientId = process.env.OIDC_CLIENT_ID ?? "taltal";
  const clientSecret = process.env.OIDC_CLIENT_SECRET ?? "";
  if (!issuer || !process.env.AUTH_SECRET) return { ok: false, relogin: false };

  let res: Response;
  try {
    const meta = await discover(issuer);
    const form = new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: refreshToken,
      client_id: clientId,
    });
    if (clientSecret) form.set("client_secret", clientSecret);
    res = await fetch(meta.token_endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", accept: "application/json" },
      body: form,
      cache: "no-store",
    });
  } catch {
    return { ok: false, relogin: false };
  }
  if (res.status >= 500) return { ok: false, relogin: false };
  // 퇴사·세션 만료·재사용 탐지 → 다시 로그인해야 한다
  if (!res.ok) return { ok: false, relogin: true };

  const token = (await res.json().catch(() => ({}))) as TokenResponse;
  let claims: TokenClaims | null = null;
  let access: TokenClaims | null = null;
  try {
    access = token.access_token ? decodeJwt(token.access_token) : null;
    claims = token.id_token ? decodeJwt(token.id_token) : access;
  } catch {
    return { ok: false, relogin: true };
  }
  if (!claims) return { ok: false, relogin: true };

  const made = await sessionFromClaims(claims, access);
  if ("error" in made) return { ok: false, relogin: true };
  return { ok: true, session: made.value, token };
}
