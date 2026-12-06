// 次の一手の「問題を探す」（v0.75.0。持ち主の判断 2026-12-06）。
// 全部の問題を、戦型・手筋（problem.kind）・状態（まだ／まちがい／正解）で絞り込む。
// 並びは問題集の並び（番号「No.3」＝問題集の何番目か。問題を足しても前の問題の番号は変わらない）。
// 外した問題は出さない。画面は src/app/NextMoveSearchScreen.tsx

import type { Problem } from './problems';
import { stateOf, type NextMoveRecord } from './records';

/** 状態：まだ解いていない・最後の答えがまちがい・最後の答えが正解 */
export type SearchStatus = 'new' | 'ng' | 'ok';

/** 絞り込み（null＝全部） */
export interface SearchFilter {
  opening: string | null;
  kind: string | null;
  status: SearchStatus | null;
}

export const NO_FILTER: SearchFilter = {
  opening: null,
  kind: null,
  status: null,
};

/** 一覧の 1 行 */
export interface SearchRow {
  problem: Problem;
  /** 問題集の何番目か（1 から） */
  no: number;
  status: SearchStatus;
}

/** 札の 1 つ（名前と、ほかの絞り込みを当てたときの問題の数） */
export interface SearchTag {
  name: string;
  count: number;
}

export interface SearchResult {
  /** 絞り込んだ行（問題集の並び） */
  rows: SearchRow[];
  /** 戦型の札（問題の多い順） */
  openings: SearchTag[];
  /** 手筋の札（問題の多い順） */
  kinds: SearchTag[];
  /** 状態ごとの数（戦型と手筋の絞り込みを当てたとき） */
  statusCounts: Record<SearchStatus, number>;
}

/** 全部の行（外した問題を除く。問題集の並び） */
export function searchRowsOf(problems: readonly Problem[], records: readonly NextMoveRecord[]): SearchRow[] {
  const { active, last } = stateOf(problems, records);
  const activeIds = new Set(active.map((p) => p.id));
  return problems.flatMap((problem, i) => {
    if (!activeIds.has(problem.id)) return [];
    const a = last.get(problem.id);
    return [
      {
        problem,
        no: i + 1,
        status: !a ? 'new' : a.ok ? 'ok' : 'ng',
      } satisfies SearchRow,
    ];
  });
}

const fits = (row: SearchRow, f: SearchFilter, skip?: keyof SearchFilter) =>
  (skip === 'opening' || f.opening === null || row.problem.opening === f.opening) &&
  (skip === 'kind' || f.kind === null || row.problem.kind === f.kind) &&
  (skip === 'status' || f.status === null || row.status === f.status);

/** 札の名前と数（ほかの絞り込みを当てた数。0 問の札も出す。並びは全部の問題での多い順なので、選び直しても動かない） */
function tagsOf(all: readonly SearchRow[], key: 'opening' | 'kind', f: SearchFilter): SearchTag[] {
  const total = new Map<string, number>();
  const count = new Map<string, number>();
  for (const row of all) {
    const name = row.problem[key];
    total.set(name, (total.get(name) ?? 0) + 1);
    if (fits(row, f, key)) count.set(name, (count.get(name) ?? 0) + 1);
  }
  return [...total.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ja')).map(([name]) => ({ name, count: count.get(name) ?? 0 }));
}

/** 絞り込んだ一覧と札の数 */
export function searchOf(all: readonly SearchRow[], f: SearchFilter): SearchResult {
  const statusCounts: Record<SearchStatus, number> = { new: 0, ng: 0, ok: 0 };
  for (const row of all) if (fits(row, f, 'status')) statusCounts[row.status]++;
  return {
    rows: all.filter((row) => fits(row, f)),
    openings: tagsOf(all, 'opening', f),
    kinds: tagsOf(all, 'kind', f),
    statusCounts,
  };
}

/** 続けて解く：絞り込んだ問題を一覧の並びで。今続けて解いている間に出したものは出さない */
export function pickSearch(all: readonly SearchRow[], f: SearchFilter, skip: ReadonlySet<string>): Problem | null {
  return all.find((row) => fits(row, f) && !skip.has(row.problem.id))?.problem ?? null;
}
