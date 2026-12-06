// LINE などのアプリの中のブラウザ（アプリ内ブラウザ）への対応。
//
// アプリ内ブラウザでは service worker や「cross-origin isolated」が使えないことが多く、
// エンジン（将棋 AI）が動かない。データも Chrome・Safari とは別の場所に保存されてしまう。
// そこで LINE で開かれたときは、LINE の決まり（URL に ?openExternalBrowser=1 を付ける）で
// いつものブラウザ（Chrome・Safari）に開き直してもらう。

/** LINE が外部のブラウザで開くための URL の印 */
const EXTERNAL_PARAM = 'openExternalBrowser';

/** LINE のアプリ内ブラウザか（ブラウザの名乗り User-Agent に「Line/」が入る） */
export function isLineBrowser(ua: string = navigator.userAgent): boolean {
  return /\bLine\//i.test(ua);
}

/** LINE やほかのアプリ（Instagram・Facebook・Android の WebView）の中のブラウザらしいか */
export function isInAppBrowser(ua: string = navigator.userAgent): boolean {
  return isLineBrowser(ua) || /FBAN|FBAV|Instagram|; wv\)/i.test(ua);
}

/**
 * アプリの起動の最初に呼ぶ。
 * - LINE の中で開かれたら、印を付けた URL へ移り、いつものブラウザで開き直してもらう（1 回だけ）
 * - いつものブラウザで開かれたら、URL に残った印を消す（見た目を元に戻すだけ）
 * 移ったときは true を返す。
 */
export function openInExternalBrowserIfNeeded(): boolean {
  const url = new URL(location.href);
  const marked = url.searchParams.has(EXTERNAL_PARAM);
  if (isLineBrowser()) {
    // 印がもう付いている → 一度試した。くり返さない（画面で案内する）
    if (marked) return false;
    url.searchParams.set(EXTERNAL_PARAM, '1');
    location.replace(url.href);
    return true;
  }
  if (marked) {
    url.searchParams.delete(EXTERNAL_PARAM);
    history.replaceState(history.state, '', url.href);
  }
  return false;
}
