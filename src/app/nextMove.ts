// 次の一手の問題と記録（v0.62.0）を画面どうしで共有する。
// 問題は次の一手のタブ（とその下の画面）を開いたときに 1 回だけ読む（定跡帳を開く速さを変えないため、別のかたまり）。
// 記録は最初に使うときに 1 回読み、保存のたびに読み直す。

import { signal } from '@preact/signals';
import { loadBundledProblems, type Problem } from '../next-move/problems';
import { hideIdOf, newAttemptId, type NextMoveAttempt, type NextMoveRecord } from '../next-move/records';
import { NO_FILTER, type SearchFilter } from '../next-move/search';
import { listNextMove, putNextMove } from '../storage/nextMove';
import { askPersistOnce } from '../storage/persist';

export interface ProblemSet {
  problems: Problem[];
  /** 形がおかしくて出さなかった問題の数 */
  skipped: number;
  /** 見本の問題か（画面に小さく「見本の問題です」） */
  sample: boolean;
}

/** 同梱の問題（読み込む前は null） */
export const problemSet = signal<ProblemSet | null>(null);
/** 次の一手の記録（読み込む前は null） */
export const nextMoveRecords = signal<NextMoveRecord[] | null>(null);

/** 問題を探すの絞り込み（アプリを開いている間だけ覚える。解いて一覧に戻っても同じ絞り込みのまま。続けて解くもこれを使う） */
export const searchFilter = signal<SearchFilter>(NO_FILTER);

let loadingProblems: Promise<ProblemSet> | null = null;
let loadingRecords: Promise<NextMoveRecord[]> | null = null;

export function ensureProblems(): Promise<ProblemSet> {
  if (problemSet.value) return Promise.resolve(problemSet.value);
  loadingProblems ??= loadBundledProblems()
    .then((set) => {
      problemSet.value = set;
      return set;
    })
    .finally(() => {
      loadingProblems = null;
    });
  return loadingProblems;
}

export async function refreshNextMove(): Promise<NextMoveRecord[]> {
  const list = await listNextMove();
  nextMoveRecords.value = list;
  return list;
}

export function ensureNextMove(): Promise<NextMoveRecord[]> {
  if (nextMoveRecords.value) return Promise.resolve(nextMoveRecords.value);
  loadingRecords ??= refreshNextMove().finally(() => {
    loadingRecords = null;
  });
  return loadingRecords;
}

/** 1 回答えた記録を足す */
export async function saveAttempt(a: Omit<NextMoveAttempt, 'id'>): Promise<NextMoveAttempt> {
  const rec: NextMoveAttempt = { id: newAttemptId(a.at), ...a };
  await putNextMove(rec);
  await refreshNextMove();
  askPersistOnce();
  return rec;
}

/** 問題を外す・戻す */
export async function setHidden(problemId: string, hidden: boolean, at = Date.now()): Promise<void> {
  await putNextMove({ id: hideIdOf(problemId), problemId, at, hidden });
  await refreshNextMove();
}
