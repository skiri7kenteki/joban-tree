// 次の一手のタブと成績の図（v0.69.0。持ち主の判断 2026-12-05）：最近の正答率と ●× の帯、進み具合の棒、正答率の移り変わりの折れ線。
// 棒と帯は HTML と CSS、折れ線は手書きの SVG（ライブラリは足さない）。数えるのは src/next-move/records.ts の statsOf

import { ResultMark } from '../components/ResultMark';
import { percent, RECENT, TREND_SIZE, type NextMoveStats, type TrendPoint } from '../next-move/records';

/** 差の文字（「＋15」「−10」「±0」） */
const diffText = (n: number) => (n > 0 ? `＋${n}` : n < 0 ? `−${-n}` : '±0');

/** タブのいちばん上の「調子」：最近 20 問の正答率（初めての答え）・その前の 20 問との差・●× の帯 */
export function Condition({ stats }: { stats: NextMoveStats }) {
  const { recent, recentRate, recentDiff } = stats;
  if (recentRate === null) {
    return (
      <section class="nm-form" data-testid="nm-summary">
        <p class="muted" data-testid="nm-recent-empty">
          まだ解いていません
        </p>
      </section>
    );
  }
  const ok = recent.filter(Boolean).length;
  return (
    <section class="nm-form" data-testid="nm-summary">
      {/* 20 問に足りないうちは、数えた数を見出しに出す */}
      <p class="muted nm-form-label">最近{recent.length}問の正答率</p>
      <div class="nm-form-main">
        <span class="nm-big nm-form-rate num" data-testid="nm-summary-rate">
          {recentRate}
          <small>%</small>
        </span>
        {recentDiff !== null && (
          <span class="nm-form-diff" data-testid="nm-diff">
            <strong class={recentDiff > 0 ? 'num up' : recentDiff < 0 ? 'num down' : 'num muted'}>{diffText(recentDiff)}</strong>
            <span class="muted">その前の{RECENT}問より</span>
          </span>
        )}
      </div>
      <div class="nm-band" data-testid="nm-recent" role="img" aria-label={`左が古い順に ${recent.map((r) => (r ? '◯' : '×')).join('')}`}>
        {recent.map((r, i) => (
          <span key={i} class={r ? 'nm-band-cell ok' : 'nm-band-cell ng'} data-testid="nm-recent-chip" data-ok={r ? '1' : '0'}>
            <ResultMark ok={r} />
          </span>
        ))}
      </div>
      <p class="muted num nm-band-note" data-testid="nm-band-note">
        {ok}／{recent.length} 正解
      </p>
    </section>
  );
}

/** 進み具合の棒（緑。残りは --color-track） */
export function ProgressBar({ done, total }: { done: number; total: number }) {
  return (
    <div class="nm-progress-bar" data-testid="nm-progress" role="img" aria-label={`${total}問中 ${done}問`}>
      <span class="nm-rate-fill" style={{ width: `${total > 0 ? (done / total) * 100 : 0}%` }} />
    </div>
  );
}

// 折れ線の大きさ（SVG の中の座標。画面の幅に合わせて拡大・縮小する）
const W = 320;
const H = 150;
const LEFT = 38;
const RIGHT = 6;
const TOP = 10;
const BOTTOM = 22;
/** 横軸の文字を出す数の目安（まとまりが増えたら間引く） */
const MAX_LABELS = 6;

/** 正答率の移り変わり：初めて解いた答えを 20 問ずつ。点と線。20 問に足りない最後のまとまりは白抜き */
export function TrendChart({ points }: { points: readonly TrendPoint[] }) {
  if (points.length < 2) {
    return (
      <p class="muted" data-testid="nm-trend-empty">
        {/* 点が 2 つになるのは TREND_SIZE＋1 問目から */}
        あと {TREND_SIZE + 1 - points.reduce((n, p) => n + p.total, 0)}問で出ます。
      </p>
    );
  }
  const step = (W - LEFT - RIGHT) / points.length;
  const x = (i: number) => LEFT + step * (i + 0.5);
  const y = (rate: number) => TOP + ((H - TOP - BOTTOM) * (100 - rate)) / 100;
  const every = Math.ceil(points.length / MAX_LABELS);
  const rates = points.map((p) => percent(p.ok, p.total));
  const label = points.map((p, i) => `${p.from}問目から ${rates[i]}%${p.total < TREND_SIZE ? '（途中）' : ''}`).join('、');
  return (
    <>
      <svg class="nm-trend" data-testid="nm-trend" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {[0, 50, 100].map((r) => (
          <g key={r}>
            <line class="nm-trend-grid" x1={LEFT} x2={W - RIGHT} y1={y(r)} y2={y(r)} />
            <text class="nm-trend-text" x={LEFT - 6} y={y(r) + 4} text-anchor="end">
              {r}%
            </text>
          </g>
        ))}
        <polyline class="nm-trend-line" points={rates.map((r, i) => `${x(i)},${y(r)}`).join(' ')} />
        {points.map((p, i) => (
          <g key={p.from}>
            <circle class={p.total < TREND_SIZE ? 'nm-trend-dot partial' : 'nm-trend-dot'} data-testid="nm-trend-dot" data-rate={rates[i]} cx={x(i)} cy={y(rates[i])} r={4} />
            {i % every === 0 && (
              <text class="nm-trend-text" x={x(i)} y={H - 6} text-anchor="middle">
                {p.from}〜
              </text>
            )}
          </g>
        ))}
      </svg>
      {points[points.length - 1].total < TREND_SIZE && <p class="muted num nm-trend-note">白い点は途中（{points[points.length - 1].total}問）</p>}
    </>
  );
}
