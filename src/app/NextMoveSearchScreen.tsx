// 次の一手の「問題を探す」（#/next-move/search）。v0.75.0、持ち主の判断 2026-12-06（案 A「札で絞って一覧」）。
// - 全部の問題を、戦型・手筋・状態（まだ／まちがい／正解）の札で絞り込み、件数と［続けて解く ›］、その下に一覧
// - 一覧の 1 行：小さな盤・番号「No.3」（問題集の何番目か）と手番・手筋と戦型の札・状態の印。行を押すとその 1 問を解く
// - まだ解いていない問題にも手筋の札を出す（この画面だけ。持ち主の判断 2026-12-06）
// - ここから解いた答えは正答率に入れない（retry: true。正答率は［問題を解く］で初めて解いた答えだけ）
// - 絞り込みはアプリを開いている間だけ覚える（src/app/nextMove.ts の searchFilter）
// 計算は src/next-move/search.ts

import { ResultMark } from '../components/ResultMark';
import { searchOf, searchRowsOf, type SearchFilter, type SearchRow, type SearchStatus, type SearchTag } from '../next-move/search';
import { sideToMove } from '../shogi/position';
import { SmallBoard } from './NextMoveHistoryScreen';
import { useNextMoveData } from './NextMoveScreen';
import { searchFilter } from './nextMove';
import { backTo, go } from './router';

const STATUSES: { value: SearchStatus | null; label: string }[] = [
  { value: null, label: '全部' },
  { value: 'new', label: 'まだ' },
  { value: 'ng', label: 'まちがい' },
  { value: 'ok', label: '正解' },
];

/** 絞り込みを 1 つ変える */
const setFilter = (patch: Partial<SearchFilter>) => {
  searchFilter.value = { ...searchFilter.value, ...patch };
};

export function NextMoveSearchScreen() {
  const { error, set, records } = useNextMoveData();
  const filter = searchFilter.value;
  const header = (
    <div class="screen-header list-header settings-sub-header">
      <button type="button" class="btn btn-ghost btn-back btn-back-labeled" aria-label="‹ 次の一手" data-testid="nm-search-back" onClick={() => backTo('/next-move')}>
        ‹<span class="back-text"> 次の一手</span>
      </button>
      <h1>問題を探す</h1>
    </div>
  );
  if (error) return <p class="status-ng">{error}</p>;
  if (!set || !records) return <p class="muted">読み込み中…</p>;
  const result = searchOf(searchRowsOf(set.problems, records), filter);

  return (
    <>
      {header}
      <TagGroup label="戦型" testid="opening" tags={result.openings} value={filter.opening} onPick={(opening) => setFilter({ opening })} />
      <TagGroup label="手筋" testid="kind" tags={result.kinds} value={filter.kind} onPick={(kind) => setFilter({ kind })} />
      <div class="nm-filter nm-search-status" role="group" aria-label="状態">
        {STATUSES.map((s) => (
          <button
            type="button"
            key={s.label}
            class="chip"
            data-testid={`nm-search-status-${s.value ?? 'all'}`}
            aria-pressed={filter.status === s.value}
            onClick={() => setFilter({ status: s.value })}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div class="nm-search-count">
        <p class="num" data-testid="nm-search-count">
          <b>{result.rows.length}</b>問
        </p>
        <button type="button" class="btn btn-primary" data-testid="nm-search-play" disabled={result.rows.length === 0} onClick={() => go('/next-move/search/play')}>
          続けて解く<span aria-hidden="true"> ›</span>
        </button>
      </div>
      {result.rows.length === 0 ? (
        <p class="muted" data-testid="nm-search-empty">
          当てはまる問題はありません。
        </p>
      ) : (
        <div class="nm-history-list">
          {result.rows.map((r) => (
            <Row key={r.problem.id} row={r} />
          ))}
        </div>
      )}
    </>
  );
}

/** 札の組（全部＋名前と数）。選んでいる札を押すと全部に戻る */
function TagGroup({ label, testid, tags, value, onPick }: { label: string; testid: string; tags: SearchTag[]; value: string | null; onPick: (name: string | null) => void }) {
  return (
    <div class="nm-search-group">
      <p class="muted nm-search-label">{label}</p>
      <div class="nm-search-tags" role="group" aria-label={label} data-testid={`nm-search-${testid}`}>
        <button type="button" class="nm-search-tag" aria-pressed={value === null} onClick={() => onPick(null)}>
          全部
        </button>
        {tags.map((t) => (
          <button type="button" key={t.name} class="nm-search-tag" aria-pressed={value === t.name} onClick={() => onPick(value === t.name ? null : t.name)}>
            {t.name}
            <span class="nm-search-n num">{t.count}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/** 1 行：押すとその問題を解く */
function Row({ row }: { row: SearchRow }) {
  const { problem, no, status } = row;
  return (
    <button
      type="button"
      class="nm-history-row"
      data-testid="nm-search-row"
      data-problem-id={problem.id}
      onClick={() => go(`/next-move/search/problem/${encodeURIComponent(problem.id)}`)}
    >
      <SmallBoard problem={problem} />
      <span class="nm-history-info">
        <span class="nm-history-last">
          <StatusMark status={status} />
          <b class="num">No.{no}</b>
          <span class="muted nm-search-turn">{sideToMove(problem.sfen) === 'black' ? '☗ 先手番' : '☖ 後手番'}</span>
        </span>
        <span class="nm-tags">
          <span class="kind-tag">{problem.kind}</span>
          <span class="kind-tag">{problem.opening}</span>
          {problem.level && <span class="kind-tag">{problem.level}</span>}
        </span>
      </span>
    </button>
  );
}

/** 状態の印：正解＝●、まちがい＝×（解いた履歴と同じ札）、まだ＝点線の縁の「まだ」 */
function StatusMark({ status }: { status: SearchStatus }) {
  if (status === 'new')
    return (
      <span class="nm-chip new" data-testid="nm-search-mark">
        まだ
      </span>
    );
  const ok = status === 'ok';
  return (
    <span class={ok ? 'nm-chip ok' : 'nm-chip ng'} data-testid="nm-search-mark" role="img" aria-label={ok ? '正解' : 'まちがい'}>
      {ok ? <ResultMark ok /> : '×'}
    </span>
  );
}
