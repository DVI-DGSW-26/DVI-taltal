/**
 * keycloak.ts — 통합 로그인 토큰으로 세션을 만들고 갱신한다
 *
 * 행사 아카이브(company-events/lib/keycloak.js)와 같은 방식이다.
 *
 *   taltal_session  서명한 세션        SESSION_MINUTES
 *   taltal_rt       refresh token      Keycloak 이 준 refresh_expires_in
 *   taltal_at       access token       세션과 같이 끝난다
 *
 * access token 은 proxy 와 서버 렌더링이 스크래핑 백엔드에 Authorization: Bearer 로
 * 붙인다 — 백엔드가 사람마다 숨김·관심을 따로 저장한다. 세션 만료를 access token
 * 만료보다 조금 앞에 두어서, 토큰이 끝나기 전에 세션이 먼저 끝나고 기존 갱신 경로가
 * 토큰까지 새로 받게 한다.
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
export const ACCESS_COOKIE = "taltal_at";

/** access token 이 끝나기 이만큼 전에 세션을 끝낸다 — 시계 차이로 백엔드가 먼저 401 을 주지 않게 */
const ACCESS_SKEW_SECONDS = 30;

/** refresh_expires_in 이 없을 때 쓰는 값 (Keycloak 기본 SSO 세션 길이) */
const DEFAULT_REFRESH_SECONDS = 12 * 3600;

export interface TokenResponse {
  id_token?: string;
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  refresh_expires_in?: number;
}

/** 서명한 세션 값과 만료 시각(초) */
export interface SessionCookie {
  value: string;
  exp: number;
}

const secure = process.env.NODE_ENV === "production";

/**
 * 토큰에서 세션을 만든다. 재직자(realm 역할 employee)가 아니면 오류 문구를 돌려준다.
 * 로그인과 갱신이 같은 기준을 쓰게 한 곳에 둔다 — 갱신 때 역할이 빠졌으면 바로 끊긴다.
 */
export async function sessionFromClaims(
  claims: TokenClaims,
  access: TokenClaims | null,
): Promise<SessionCookie | { error: string }> {
  if (!claims.sub) return { error: "계정 식별자가 없습니다." };
  // 백엔드에 사용자를 알리는 토큰이다. 없으면 세션을 만들지 않는다
  if (!access?.exp) return { error: "통합 로그인에서 접근 토큰을 받지 못했습니다." };

  /* 재직자 확인 — realm 역할은 보통 access token 에 실린다. 둘 다 본다 */
  const realmRoles = [
    ...(claims.realm_access?.roles ?? []),
    ...(access?.realm_access?.roles ?? []),
  ];
  if (!realmRoles.includes("employee")) {
    return { error: "재직 중이며 부서가 배정된 계정만 이용할 수 있습니다. 관리팀에 문의해주세요." };
  }

  /* 사용자 식별은 sub — 예전처럼 전 직원이 같은 쿠키 값을 갖지 않는다 */
  const exp = Math.min(
    access.exp - ACCESS_SKEW_SECONDS,
    Math.floor(Date.now() / 1000) + SESSION_MINUTES * 60,
  );
  const value = await signPayload({
    sub: claims.sub,
    name: claims.name || claims.preferred_username || "사내 계정",
    email: String(claims.email || "").toLowerCase(),
    exp,
  });
  return { value, exp };
}

/** 세션·access token·refresh token 을 쿠키에 심는다 */
export function setSessionCookies(res: NextResponse, session: SessionCookie, token: TokenResponse) {
  const maxAge = Math.max(1, session.exp - Math.floor(Date.now() / 1000));
  res.cookies.set(AUTH_COOKIE, session.value, {
    httpOnly: true,
    sameSite: "lax",
    secure,
    path: "/",
    maxAge,
  });
  if (token.access_token) {
    res.cookies.set(ACCESS_COOKIE, token.access_token, {
      httpOnly: true,
      sameSite: "lax",
      secure,
      path: "/",
      maxAge,
    });
  }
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

/** 세션·access token·refresh token 을 지운다 — 갱신 실패·로그아웃 */
export function clearSessionCookies(res: NextResponse) {
  res.cookies.set(AUTH_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(ACCESS_COOKIE, "", { path: "/", maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, "", { path: REFRESH_PATH, maxAge: 0 });
}

/** 통합 로그인 세션을 끝낸다. 다른 사내 서비스에서도 로그아웃된다. 끝내지 못했으면 false */
export async function endSsoSession(refreshToken: string | undefined): Promise<boolean> {
  if (!refreshToken) return false;
  try {
    const meta = await discover(process.env.OIDC_ISSUER ?? "");
    if (!meta.end_session_endpoint) return false;
    const form = new URLSearchParams({
      refresh_token: refreshToken,
      client_id: process.env.OIDC_CLIENT_ID ?? "taltal",
    });
    if (process.env.OIDC_CLIENT_SECRET) form.set("client_secret", process.env.OIDC_CLIENT_SECRET);
    const res = await fetch(meta.end_session_endpoint, {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export type RefreshResult =
  | { ok: true; session: SessionCookie; token: TokenResponse }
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
  return { ok: true, session: made, token };
}
