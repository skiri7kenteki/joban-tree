// 次の一手のタブと成績の図（v0.69.0〜。持ち主の判断 2026-12-05）：駒の絵、最近の結果（めくれる ●×）、進み具合の棒、正答率の移り変わりの折れ線。
// 棒と帯は HTML と CSS、折れ線は手書きの SVG（ライブラリは足さない）。数えるのは src/next-move/records.ts の statsOf

import { ResultMark } from '../components/ResultMark';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { percent, RESULT_PAGE, TREND_SIZE, type TrendPoint } from '../next-move/records';

/** 次の問題のカードの、線だけの駒に「?」（持ち主の画像の形を測って描いた。2026-12-05） */
export function QuestionPiece() {
  return (
    <svg class="nm-piece" viewBox="40 30 500 520" aria-hidden="true">
      <path class="nm-piece-edge" d="M294 52L446 140L508 532H78L142 140Z" />
      <path class="nm-piece-q" d="M242 266V262A49.5 44 0 0 1 341 262C341 282 333 294 316 305C300 316 289 324 289 342V367" />
      <circle class="nm-piece-dot" cx="291" cy="409" r="16.5" />
    </svg>
  );
}

/**
 * 最近の結果：初めての答えを 8 問ずつの 1 枚にして、横にめくる（最大 5 枚。開いたときは最新の 1 枚）。
 * 下に解いた順の通し番号、その下にページの点。めくるのはブラウザの横スクロール（scroll-snap）で、仕組みは足さない
 */
export function RecentResults({ results, from }: { results: readonly boolean[]; from: number }) {
  const pages: { start: number; marks: readonly boolean[] }[] = [];
  for (let i = 0; i < results.length; i += RESULT_PAGE) pages.push({ start: from + i, marks: results.slice(i, i + RESULT_PAGE) });
  const [page, setPage] = useState(pages.length - 1);
  const scroller = useRef<HTMLDivElement>(null);
  // 開いたときは最新の 1 枚（いちばん右）を見せる
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
    setPage(pages.length - 1);
  }, [pages.length]);
  const onScroll = () => {
    const el = scroller.current;
    if (el && el.clientWidth > 0) setPage(Math.round(el.scrollLeft / el.clientWidth));
  };
  return (
    <>
      <div class="nm-pages" ref={scroller} onScroll={onScroll} data-testid="nm-recent">
        {pages.map((p) => (
          <div key={p.start} class="nm-page" data-testid="nm-recent-page">
            {p.marks.map((ok, i) => (
              <div key={i} class="nm-result-cell" data-testid="nm-recent-chip" data-ok={ok ? '1' : '0'} aria-label={`${p.start + i}問目 ${ok ? '正解' : 'まちがい'}`}>
                <ResultMark ok={ok} />
                <span class="num">{p.start + i}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {pages.length > 1 && (
        <div class="nm-dots" aria-hidden="true" data-testid="nm-recent-dots">
          {pages.map((p, i) => (
            <span key={p.start} class={i === page ? 'on' : undefined} />
          ))}
        </div>
      )}
    </>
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
