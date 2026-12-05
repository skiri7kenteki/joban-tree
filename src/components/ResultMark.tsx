// 正誤の印：正解＝木の茶の ●、まちがい＝朱の ×（持ち主の判断 2026-12-05）。色と大きさは app.css の .result-mark
// 読み上げは周りの文字や aria-label がするので、絵は読み上げない

export function ResultMark({ ok }: { ok: boolean }) {
  return (
    <svg class="result-mark" viewBox="0 0 14 14" aria-hidden="true">
      {ok ? <circle cx="7" cy="7" r="4.9" /> : <path d="M3.4 3.4 10.6 10.6M10.6 3.4 3.4 10.6" />}
    </svg>
  );
}
