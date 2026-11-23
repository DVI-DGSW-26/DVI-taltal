/**
 * renew.ts — 화면의 API 요청이 401 을 받았을 때 세션을 이어 붙인다
 *
 * 1. /api/auth/refresh 를 한 번 부른다. 동시에 여러 요청이 401 을 받아도 갱신은
 *    한 번만 한다 — refresh token 은 한 번만 쓸 수 있다.
 * 2. 갱신되면 원래 요청을 다시 보낸다.
 * 3. 안 되면 버튼 없이 바로 통합 로그인으로 보낸다. SSO 가 살아 있으면 화면 없이 돌아온다.
 *    로그인하고 돌아와서 1분 안에 또 실패하면 반복 이동으로 보고 멈춘 뒤 안내한다.
 */

/** 마지막으로 로그인에 보낸 시각 (sessionStorage) */
const LOGIN_REDIRECT_KEY = "taltal:login-redirect";
/** 로그인에 보낸 뒤 이 안에 다시 실패하면 반복 이동으로 보고 멈춘다 */
const LOGIN_LOOP_MS = 60_000;

/** ok: 갱신됨 · relogin: 다시 로그인해야 함 · down: 통합 로그인 서버에 닿지 못함 */
export type RenewResult = "ok" | "relogin" | "down";

let renewing: Promise<RenewResult> | null = null;

/** 세션 갱신. 동시에 불러도 요청은 하나만 나간다 */
export function renewSession(): Promise<RenewResult> {
  renewing ??= fetch("/api/auth/refresh", {
    method: "POST",
    headers: { Accept: "application/json" },
  })
    .then((r): RenewResult => (r.ok ? "ok" : r.status === 401 ? "relogin" : "down"))
    .catch((): RenewResult => "down")
    .finally(() => {
      renewing = null;
    });
  return renewing;
}

function readLastRedirect(): number {
  try {
    return Number(sessionStorage.getItem(LOGIN_REDIRECT_KEY)) || 0;
  } catch {
    return 0; // 저장소를 못 쓰면(시크릿 모드 등) 막지 않고 보낸다
  }
}

function writeLastRedirect() {
  try {
    sessionStorage.setItem(LOGIN_REDIRECT_KEY, String(Date.now()));
  } catch {}
}

/** 통합 로그인으로 보낸다. 방금 다녀왔는데 또 실패한 것이면 보내지 않고 안내 화면에서 멈춘다 */
export function goLogin() {
  const here = window.location.pathname + window.location.search;
  if (Date.now() - readLastRedirect() < LOGIN_LOOP_MS) {
    const stop = new URL("/login", window.location.origin);
    stop.searchParams.set(
      "error",
      "로그인을 유지하지 못했습니다. 아래 버튼으로 다시 로그인해 주세요. 계속되면 관리팀에 문의해주세요.",
    );
    stop.searchParams.set("from", here);
    window.location.assign(stop.toString());
    return;
  }
  writeLastRedirect();
  window.location.assign(`/api/auth/login?next=${encodeURIComponent(here)}`);
}
