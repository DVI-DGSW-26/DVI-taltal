/**
 * /api/auth/refresh — 세션을 refresh token 으로 연장한다. 갱신은 여기에서만 한다.
 *
 * GET  ?next=  페이지 이동. 세션이 끝난 채 페이지를 열면 proxy 가 여기로 보낸다.
 *              성공하면 원래 주소로, 다시 로그인해야 하면 버튼 없이 바로 통합
 *              로그인으로 보낸다. SSO 가 살아 있으면 화면 없이 돌아온다.
 * POST         화면의 API 요청이 401 을 받았을 때 한 번 부른다 (lib/renew.ts).
 *              200 이면 같은 요청을 다시 보내고, 401 이면 화면이 통합 로그인으로 간다.
 * DELETE       로그아웃. 통합 로그인까지 끝낸다 — refresh token 쿠키가 이 경로에만 실려 온다.
 *              ssoEnded 가 false 면 통합 로그인은 남아 있다.
 *
 * 다른 탭이 방금 갱신해 세션이 아직 살아 있으면 갱신하지 않는다 — refresh token 은
 * 한 번만 쓸 수 있어서, 같은 토큰으로 또 갱신하면 실패한다.
 */
import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, verifyPayload, type Session } from "@/lib/auth";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  clearSessionCookies,
  endSsoSession,
  refreshSession,
  setSessionCookies,
} from "@/lib/keycloak";
import { safePath } from "@/lib/oidc";

/** 세션이 이만큼 넘게 남았으면 갱신하지 않는다 */
const FRESH_SECONDS = 30;

async function isFresh(req: NextRequest): Promise<boolean> {
  // access token 쿠키가 없으면(배포 전에 만든 세션 등) 갱신해서 받아야 한다
  if (!req.cookies.get(ACCESS_COOKIE)?.value) return false;
  const session = await verifyPayload<Session>(req.cookies.get(AUTH_COOKIE)?.value);
  return Boolean(session && session.exp - Date.now() / 1000 > FRESH_SECONDS);
}

export async function GET(req: NextRequest) {
  const next = safePath(req.nextUrl.searchParams.get("next"));
  const back = new URL(next, req.nextUrl.origin);
  if (await isFresh(req)) return NextResponse.redirect(back, 302);

  const result = await refreshSession(req.cookies.get(REFRESH_COOKIE)?.value);
  if (result.ok) {
    const res = NextResponse.redirect(back, 302);
    setSessionCookies(res, result.session, result.token);
    return res;
  }

  if (!result.relogin) {
    const url = new URL("/login", req.nextUrl.origin);
    url.searchParams.set(
      "error",
      "통합 로그인 서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요.",
    );
    url.searchParams.set("from", next);
    return NextResponse.redirect(url, 302);
  }

  // 로그인 화면을 거치지 않고 바로 통합 로그인으로 보낸다. 실패하면 callback 이
  // /login?error=... 로 멈추므로 자동 재시도 루프로 이어지지 않는다.
  const login = new URL("/api/auth/login", req.nextUrl.origin);
  if (next !== "/") login.searchParams.set("next", next);
  const res = NextResponse.redirect(login, 302);
  clearSessionCookies(res);
  return res;
}

export async function POST(req: NextRequest) {
  if (await isFresh(req)) return NextResponse.json({ ok: true });

  const result = await refreshSession(req.cookies.get(REFRESH_COOKIE)?.value);
  if (result.ok) {
    const res = NextResponse.json({ ok: true });
    setSessionCookies(res, result.session, result.token);
    return res;
  }
  if (!result.relogin) {
    return NextResponse.json(
      { detail: "통합 로그인 서버에 연결하지 못했습니다. 잠시 후 다시 시도해주세요." },
      { status: 503 },
    );
  }
  const res = NextResponse.json({ detail: "로그인이 필요합니다." }, { status: 401 });
  clearSessionCookies(res);
  return res;
}

export async function DELETE(req: NextRequest) {
  const ssoEnded = await endSsoSession(req.cookies.get(REFRESH_COOKIE)?.value);
  const res = NextResponse.json({ ssoEnded });
  clearSessionCookies(res);
  return res;
}
