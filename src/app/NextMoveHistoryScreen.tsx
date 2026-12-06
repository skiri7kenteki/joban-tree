// 次の一手の解いた履歴（#/next-move/history）。v0.64.0、持ち主の判断 2026-12-04。
// - 解いた問題を、問題ごとに 1 行、最後に解いた日時の新しい順に直近 50問まで（［もっと見る］は付けない）
// - 絞り込み［全部］［まちがい］［正解］は、その 50問の中から最後の答えで分ける（画面を離れたら忘れる）
// - 行を押すと、その 1 問を解く（#/next-move/problem/<id>。src/app/NextMovePlayScreen.tsx）
// - 一覧だけ。解いた問題を無作為に続けて出す「もう一周」と ★（お気に入り）は作らない
// 一覧の元は src/next-move/records.ts の historyOf

import { useEffect, useRef, useState } from 'preact/hooks';
import { ResultMark } from '../components/ResultMark';
import { Board } from '../components/Board';
import type { Problem } from '../next-move/problems';
import { HISTORY_LIMIT, historyOf, statsOf, type HistoryRow } from '../next-move/records';
import { sideToMove } from '../shogi/position';
import { gameDate } from './GamesScreen';
import { useNextMoveData } from './NextMoveScreen';
import { backTo, go } from './router';

type Filter = 'all' | 'ng' | 'ok';

const FILTERS: { value: Filter; label: string }[] = [
  { value: 'all', label: '全部' },
  { value: 'ng', label: 'まちがい' },
  { value: 'ok', label: '正解' },
];

/** 日時の文字（「12/03 14:25」。ほかの年は年も） */
function dateTimeText(at: number): string {
  const d = new Date(at);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${gameDate(at)} ${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** 前に一覧を出したときの、いちばん新しい答えの日時（アプリを開いている間だけ覚える） */
let shownNewestAt = 0;

/** 前に出した後で解いた問題があれば、一覧の先頭を見せる（解かずに戻ったときは、元のスクロールの位置のまま） */
function useTopWhenSolved(newestAt: number | undefined) {
  useEffect(() => {
    if (newestAt === undefined) return;
    const solved = newestAt > shownNewestAt;
    shownNewestAt = newestAt;
    // ブラウザが戻る前の位置に合わせた後で、先頭へ
    if (solved) requestAnimationFrame(() => window.scrollTo(0, 0));
  }, [newestAt]);
}

export function NextMoveHistoryScreen() {
  const { error, set, records } = useNextMoveData();
  const [filter, setFilter] = useState<Filter>('all');
  const rows = set && records ? historyOf(set.problems, records) : [];
  useTopWhenSolved(rows[0]?.last.at);
  const header = (
    <div class="screen-header list-header settings-sub-header">
      <button type="button" class="btn btn-ghost btn-back btn-back-labeled" aria-label="‹ 次の一手" data-testid="nm-history-back" onClick={() => backTo('/next-move')}>
        ‹<span class="back-text"> 次の一手</span>
      </button>
      <h1>解いた履歴</h1>
    </div>
  );
  if (error) return <p class="status-ng">{error}</p>;
  if (!set || !records) return <p class="muted">読み込み中…</p>;
  const shown = rows.filter((r) => filter === 'all' || r.last.ok === (filter === 'ok'));
  const more = statsOf(set.problems, records).answered > HISTORY_LIMIT;

  return (
    <>
      {header}
      <div class="nm-filter" role="group" aria-label="絞り込み">
        {FILTERS.map((f) => (
          <button type="button" key={f.value} class="chip" data-testid={`nm-filter-${f.value}`} aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
            {f.label}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <p class="muted" data-testid="nm-history-empty">
          まだありません。
        </p>
      ) : (
        <div class="nm-history-list">
          {shown.map((r) => (
            <Row key={r.problem.id} row={r} />
          ))}
        </div>
      )}
      {more && (
        <p class="muted nm-history-note" data-testid="nm-history-note">
          直近 {HISTORY_LIMIT}問を出しています。
        </p>
      )}
    </>
  );
}

/** 1 行：押すとその問題を解く */
function Row({ row }: { row: HistoryRow }) {
  const { problem, last, tries, okCount } = row;
  return (
    <button
      type="button"
      class="nm-history-row"
      data-testid="nm-history-row"
      data-problem-id={problem.id}
      onClick={() => go(`/next-move/problem/${encodeURIComponent(problem.id)}`)}
    >
      <SmallBoard problem={problem} />
      <span class="nm-history-info">
        <span class="nm-history-last">
          <span class={last.ok ? 'nm-chip ok' : 'nm-chip ng'} data-testid="nm-history-mark" role="img" aria-label={last.ok ? '正解' : 'まちがい'}>
            {last.ok ? <ResultMark ok /> : '×'}
          </span>
          <span class="num" data-testid="nm-history-date">
            {dateTimeText(last.at)}
          </span>
        </span>
        <span class="nm-tags">
          <span class="kind-tag">{problem.kind}</span>
          <span class="kind-tag">{problem.opening}</span>
          {problem.level && <span class="kind-tag">{problem.level}</span>}
        </span>
        <span class="muted nm-history-count num" data-testid="nm-history-count">
          {tries}回 解いて {okCount}回 正解
        </span>
      </span>
    </button>
  );
}

/** 小さな盤（後手番の問題は後手が手前）。50 行ぶんを一度に描くと重いので、画面の近くに来てから描く */
export function SmallBoard({ problem }: { problem: Problem }) {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        setNear(true);
        observer.disconnect();
      },
      { rootMargin: '300px' },
    );
    observer.observe(ref.current!);
    return () => observer.disconnect();
  }, []);
  return (
    <div ref={ref} class="mini-board nm-history-board" data-testid="nm-history-board">
      {near && <Board sfen={problem.sfen} lastMove={problem.last} flipped={sideToMove(problem.sfen) === 'white'} />}
    </div>
  );
}
