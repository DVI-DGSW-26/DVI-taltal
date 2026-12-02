import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, verifyPayload, type Session } from "@/lib/auth";
import { ACCESS_COOKIE, REFRESH_PATH } from "@/lib/keycloak";

export async function proxy(req: NextRequest) {
  // 사용자별 서명 세션. 예전의 "전 직원 공통 고정값" 방식을 대체했다.
  const session = await verifyPayload<Session>(req.cookies.get(AUTH_COOKIE)?.value);
  const accessToken = req.cookies.get(ACCESS_COOKIE)?.value;
  // access token 이 없는 세션(배포 전에 만든 것)은 끝난 세션처럼 갱신으로 보낸다
  if (session && accessToken) {
    if (!req.nextUrl.pathname.startsWith("/api/")) return NextResponse.next();
    // 스크래핑 백엔드로 넘어가는 요청(next.config.mjs rewrite)에 사용자를 알린다.
    // 브라우저가 보낸 Authorization 은 덮어쓴다.
    const headers = new Headers(req.headers);
    headers.set("authorization", `Bearer ${accessToken}`);
    return NextResponse.next({ request: { headers } });
  }

  // 세션은 짧게 끝나고 /api/auth/refresh 에서만 연장한다(lib/keycloak.ts).
  // API 요청과 화면 조각(RSC·미리 불러오기)은 401 만 준다 — 여기서 갱신하러
  // 보내면 동시에 여러 요청이 같은 refresh token 을 써서 세션이 끊긴다.
  // API 는 화면이 401 을 받고 한 번 갱신한다(lib/renew.ts). 화면 조각이 실패하면
  // Next 가 페이지 이동으로 다시 열고, 그 이동이 아래에서 갱신으로 간다.
  const { pathname } = req.nextUrl;
  if (pathname.startsWith("/api/") || !isPageNavigation(req)) {
    return NextResponse.json({ detail: "로그인이 필요합니다." }, { status: 401 });
  }

  // 페이지 이동은 갱신으로 보낸다. 갱신이 안 되면 로그인 화면을 거치지 않고 바로
  // 통합 로그인을 시작한다. SSO 세션이 살아 있으면(허브 등에서 이미 로그인) 화면
  // 없이 그대로 통과된다. 실패했을 때만 /login 이 뜬다 — callback 이
  // /login?error=... 로 보내므로 실패가 자동 재시도 루프로 이어지지 않는다.
  const url = req.nextUrl.clone();
  url.pathname = REFRESH_PATH;
  const next = pathname + req.nextUrl.search;
  url.search = next && next !== "/" ? `?next=${encodeURIComponent(next)}` : "";
  return NextResponse.redirect(url);
}

/** 사람이 연 페이지 이동인지. 화면 조각(RSC) 요청은 fetch 라서 document 가 아니다 */
function isPageNavigation(req: NextRequest): boolean {
  const dest = req.headers.get("sec-fetch-dest");
  if (dest) return dest === "document";
  return !req.headers.has("rsc") && (req.headers.get("accept") ?? "").includes("text/html");
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon.svg|login|api/auth).*)"],
};
