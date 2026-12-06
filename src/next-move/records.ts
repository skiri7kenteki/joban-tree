// 次の一手の記録と成績の計算（v0.62.0〜。仕様は .claude/rules/next-move.md）。
// 稽古の間隔反復は使わない。1 回答えるごとに 1 件の記録を足し、成績と復習の予定日はその記録から毎回数える（予定日は保存しない）。
// 保存は IndexedDB の nextMove（記録の id がキー）。バックアップの data.nextMove・Google ドライブの同期にも入る。
//
// 保存場所には 2 つの形が入る：
//   答えの記録 { id, problemId, at, ok, ms, move?, retry }   … 1 回答えるごとに 1 件（足すだけ。消さない）
//   外した印   { id: 'hide:<問題の id>', problemId, at, hidden } … 成績の［全部戻す］で hidden: false（新しい方が勝つ）。外すボタンは今は無い

import type { Problem } from './problems';

/** 1 回答えた記録 */
export interface NextMoveAttempt {
  /** 記録の id（端末ごとに別。合わせるときはこれで見る） */
  id: string;
  problemId: string;
  /** 答えた日時（ミリ秒） */
  at: number;
  /** 正解したか（惜しい手・ほかの手・答えを見た＝まちがい） */
  ok: boolean;
  /** かかった時間（ミリ秒） */
  ms: number;
  /** 指した手（USI。答えを見たときは無し） */
  move?: string;
  /**
   * 正答率に数えない答えか（名前は前のまま）：復習・先に復習・履歴から・問題を探すから解いた答え。
   * 正答率に数えるのは［問題を解く］で初めて解いた答えだけ（持ち主の判断 2026-12-06）
   */
  retry: boolean;
}

/** 問題を外した印（出題しない・成績に数えない） */
export interface NextMoveHide {
  id: string;
  problemId: string;
  at: number;
  hidden: boolean;
}

export type NextMoveRecord = NextMoveAttempt | NextMoveHide;

export const isHide = (r: NextMoveRecord): r is NextMoveHide => 'hidden' in r;

/** 外した印の id */
export const hideIdOf = (problemId: string) => `hide:${problemId}`;

/** 答えの記録の新しい id */
export function newAttemptId(at: number, random = Math.random): string {
  return `a-${at.toString(36)}-${Math.floor(random() * 36 ** 6)
    .toString(36)
    .padStart(6, '0')}`;
}

// ---- 形の確かめ（バックアップ・同期で読むとき） ----

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isShort = (v: unknown, max = 100): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

/** 記録 1 件の形。おかしければ理由 */
export function nextMoveProblem(raw: unknown): string | null {
  if (!isObject(raw)) return '形';
  if (!isShort(raw.id) || !isShort(raw.problemId) || !isNumber(raw.at)) return 'id・日時';
  if ('hidden' in raw) {
    if (typeof raw.hidden !== 'boolean' || raw.id !== hideIdOf(raw.problemId)) return '外した印';
    return null;
  }
  if (typeof raw.ok !== 'boolean' || !isNumber(raw.ms) || raw.ms < 0 || typeof raw.retry !== 'boolean') return '答え';
  if (raw.move !== undefined && !isShort(raw.move, 10)) return '指した手';
  return null;
}

// ---- 合わせる（Google ドライブの同期） ----

/** 何台分かの記録を合わせる：答えの記録は id で足すだけ（両方にあるものは同じ）。外した印は新しい方 */
export function mergeNextMove(lists: readonly (readonly NextMoveRecord[])[]): NextMoveRecord[] {
  const map = new Map<string, NextMoveRecord>();
  for (const r of lists.flat()) {
    const old = map.get(r.id);
    if (!old) map.set(r.id, r);
    else if (isHide(r) && isHide(old)) {
      // 新しい方。同じ日時なら、どちらの端末でも同じ方になるように中身で決める
      if (r.at > old.at || (r.at === old.at && JSON.stringify(r) > JSON.stringify(old))) map.set(r.id, r);
    }
  }
  return [...map.values()].sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

// ---- 成績の計算 ----

/** 外している問題の id */
export function hiddenIds(records: readonly NextMoveRecord[]): Set<string> {
  const latest = new Map<string, NextMoveHide>();
  for (const r of records) {
    if (!isHide(r)) continue;
    const old = latest.get(r.problemId);
    if (!old || r.at >= old.at) latest.set(r.problemId, r);
  }
  return new Set([...latest.values()].filter((r) => r.hidden).map((r) => r.problemId));
}

/** 答えの記録だけ（古い順） */
export function attemptsOf(records: readonly NextMoveRecord[]): NextMoveAttempt[] {
  return records.filter((r): r is NextMoveAttempt => !isHide(r)).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id));
}

// ---- 復習の予定日（持ち主の判断 2026-12-04・2026-12-05） ----

/** まちがえた問題を次に出すまでの日数 */
export const REVIEW_DAYS_WRONG = 1;
/** 正解した問題を次に出すまでの日数 */
export const REVIEW_DAYS_OK = 14;

/** その日時の日（端末の日付）の 0 時。days を足すと、その日数後の 0 時 */
export function dayStart(at: number, days = 0): number {
  const d = new Date(at);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + days).getTime();
}

/** 次の復習の予定日（0 時）。最後の答えの日付から、時刻でなく日で数える */
export const dueDay = (last: NextMoveAttempt): number => dayStart(last.at, last.ok ? REVIEW_DAYS_OK : REVIEW_DAYS_WRONG);

/** 今の問題集の状態：出題できる問題・まだ解いていない問題・今日の復習・予定日の前の問題 */
export interface NextMoveState {
  /** 出題する問題（外したものを除く） */
  active: Problem[];
  /** まだ解いていない問題 */
  unsolved: Problem[];
  /** 今日の復習（予定日が今日か前。予定日の古い順、同じ日なら最後に解いた時刻の古い順） */
  review: Problem[];
  /** 解いたが、予定日がまだ先の問題（並びは review と同じ） */
  later: Problem[];
  /** later のいちばん近い予定日（無ければ null） */
  nextDue: number | null;
  /** 外している問題 */
  hidden: Problem[];
  /** 問題ごとの、初めて解いたときの記録 */
  first: Map<string, NextMoveAttempt>;
  /** 問題ごとの、最後に解いたときの記録 */
  last: Map<string, NextMoveAttempt>;
}

export function stateOf(problems: readonly Problem[], records: readonly NextMoveRecord[], now = Date.now()): NextMoveState {
  const hidden = hiddenIds(records);
  const first = new Map<string, NextMoveAttempt>();
  const last = new Map<string, NextMoveAttempt>();
  for (const a of attemptsOf(records)) {
    if (!first.has(a.problemId)) first.set(a.problemId, a);
    last.set(a.problemId, a);
  }
  const active = problems.filter((p) => !hidden.has(p.id));
  const due = (p: Problem) => dueDay(last.get(p.id)!);
  const solved = active.filter((p) => last.has(p.id)).sort((a, b) => due(a) - due(b) || last.get(a.id)!.at - last.get(b.id)!.at);
  const today = dayStart(now);
  const later = solved.filter((p) => due(p) > today);
  return {
    active,
    unsolved: active.filter((p) => !first.has(p.id)),
    review: solved.filter((p) => due(p) <= today),
    later,
    nextDue: later.length > 0 ? due(later[0]) : null,
    hidden: problems.filter((p) => hidden.has(p.id)),
    first,
    last,
  };
}

/** まだ解いていない問題から無作為に 1 問（skip は今続けて解いている間に出したもの） */
export function pickUnsolved(state: NextMoveState, skip: ReadonlySet<string>, random = Math.random): Problem | null {
  const pool = state.unsolved.filter((p) => !skip.has(p.id));
  return pool.length === 0 ? null : pool[Math.floor(random() * pool.length)];
}

/** 今日の復習の次の 1 問（予定日の古い順。今続けて解いている間に出したものは出さない） */
export function pickReview(state: NextMoveState, skip: ReadonlySet<string>): Problem | null {
  return state.review.find((p) => !skip.has(p.id)) ?? null;
}

/**
 * 先に復習の次の 1 問：予定日の近い順（今日の復習が残っていれば、それが先）。
 * 今日答えた問題は後ろに回す（今まちがえた問題がすぐに出ないように。ほかに無ければ出す）
 */
export function pickAhead(state: NextMoveState, skip: ReadonlySet<string>, now = Date.now()): Problem | null {
  const pool = [...state.review, ...state.later].filter((p) => !skip.has(p.id));
  const today = dayStart(now);
  return pool.find((p) => state.last.get(p.id)!.at < today) ?? pool[0] ?? null;
}

/** 解いた履歴に出す数（直近の問題だけ。持ち主の判断 2026-12-04） */
export const HISTORY_LIMIT = 50;

/** 解いた履歴の 1 行（問題ごとに 1 件） */
export interface HistoryRow {
  problem: Problem;
  /** 最後に解いたときの記録 */
  last: NextMoveAttempt;
  /** 解いた回数 */
  tries: number;
  /** そのうち正解した回数 */
  okCount: number;
}

/** 解いた履歴：最後に解いた日時の新しい順に limit 問まで。外した問題と、今の問題集に無い問題は出さない */
export function historyOf(problems: readonly Problem[], records: readonly NextMoveRecord[], limit = HISTORY_LIMIT): HistoryRow[] {
  const { active } = stateOf(problems, records);
  const byProblem = new Map<string, NextMoveAttempt[]>();
  for (const a of attemptsOf(records)) {
    const list = byProblem.get(a.problemId);
    if (list) list.push(a);
    else byProblem.set(a.problemId, [a]);
  }
  const rows = active.flatMap((problem) => {
    const list = byProblem.get(problem.id);
    return list ? [{ problem, last: list[list.length - 1], tries: list.length, okCount: list.filter((a) => a.ok).length }] : [];
  });
  return rows.sort((a, b) => b.last.at - a.last.at).slice(0, limit);
}

/** 正答率の 1 行（種類別・戦型別・難易度別） */
export interface RateRow {
  name: string;
  /** 初めて解いたときに正解した数 */
  ok: number;
  /** 解いた数 */
  total: number;
}

/** 正答率の移り変わりの 1 まとまり（初めて解いた順に TREND_SIZE 問ずつ） */
export interface TrendPoint {
  /** 何問目からか（1、21、…） */
  from: number;
  ok: number;
  /** まとまりの問題の数（最後は TREND_SIZE に足りないことがある） */
  total: number;
}

export interface NextMoveStats {
  /** 解いた問題の数（［問題を解く］で初めて解いたものだけ。外したものを除く） */
  solved: number;
  /** 1 回でも答えた問題の数（問題を探すから解いたものも入れる。外したものを除く） */
  answered: number;
  /** 出題する問題の数 */
  total: number;
  /** 初めて解いたときに正解した数 */
  ok: number;
  /** 正答率（0〜100。まだ解いていなければ null） */
  rate: number | null;
  /** 今日の復習の数 */
  reviewCount: number;
  /** 予定日がまだ先の問題の数 */
  laterCount: number;
  /** 次の予定日（無ければ null） */
  nextDue: number | null;
  /** まだ解いていない数 */
  unsolvedCount: number;
  /** タブの「最近の結果」：最近の初めての答え（古い順。RESULT_PAGE 問ずつの区切りにそろえて、最大 RESULT_PAGES 枚分） */
  results: boolean[];
  /** results の 1 つ目が、初めて解いた順で何問目か（1 から） */
  resultsFrom: number;
  /** 今日答えた数（初めての答えと復習を合わせる。外した問題は数えない） */
  todayCount: number;
  /** 最後に復習した日時（その問題の 2 回目からの答えのいちばん新しいもの。無ければ null） */
  lastReviewAt: number | null;
  /** 正答率の移り変わり */
  trend: TrendPoint[];
  byKind: RateRow[];
  byOpening: RateRow[];
  /** 難易度の無い問題は入れない */
  byLevel: RateRow[];
}

/** 難易度の並び（ほかの名前は後ろに） */
const LEVEL_ORDER = ['やさしい', 'ふつう', 'むずかしい'];

/** タブの「最近の結果」の 1 枚の問題数と枚数（持ち主の判断 2026-12-05：画像どおり 8 問とページの点） */
export const RESULT_PAGE = 8;
export const RESULT_PAGES = 5;
/** 正答率の移り変わりのまとまりの問題数 */
export const TREND_SIZE = 20;

const okCount = (list: readonly boolean[]) => list.filter(Boolean).length;

/** 初めての答え（解いた順）を TREND_SIZE 問ずつに分ける */
function trendOf(answers: readonly boolean[]): TrendPoint[] {
  const points: TrendPoint[] = [];
  for (let i = 0; i < answers.length; i += TREND_SIZE) {
    const chunk = answers.slice(i, i + TREND_SIZE);
    points.push({ from: i + 1, ok: okCount(chunk), total: chunk.length });
  }
  return points;
}

function rows(list: readonly { name: string; ok: boolean }[], order?: readonly string[]): RateRow[] {
  const map = new Map<string, RateRow>();
  for (const { name, ok } of list) {
    const row = map.get(name) ?? { name, ok: 0, total: 0 };
    row.total++;
    if (ok) row.ok++;
    map.set(name, row);
  }
  const all = [...map.values()];
  if (order) {
    const at = (n: string) => (order.includes(n) ? order.indexOf(n) : order.length);
    return all.sort((a, b) => at(a.name) - at(b.name) || a.name.localeCompare(b.name, 'ja'));
  }
  // 解いた数の多い順
  return all.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name, 'ja'));
}

/** 正答率（%。四捨五入） */
export const percent = (ok: number, total: number): number => Math.round((ok / total) * 100);

/**
 * 成績：どの正答率も「その問題を［問題を解く］で初めて解いたとき」の答えで数える（復習の答えは入れない。覚えている問題で上がらないように）。
 * 問題を探すから初めて解いた問題（初めの答えが retry）は、正答率にも解いた数にも入れない（持ち主の判断 2026-12-06）。
 * 外した問題と、今の問題集に無い問題（入れかえた見本など）の記録は数えない
 */
export function statsOf(problems: readonly Problem[], records: readonly NextMoveRecord[], now = Date.now()): NextMoveStats {
  const state = stateOf(problems, records, now);
  const activeIds = new Map(state.active.map((p) => [p.id, p]));
  // 初めての答え（解いた順）。問題を探すから初めて解いた問題は入れない
  const answeredFirsts = [...state.first.values()].filter((a) => activeIds.has(a.problemId));
  const firsts = answeredFirsts.filter((a) => !a.retry);
  const answers = firsts.map((a) => a.ok);
  const ok = okCount(answers);
  const rateOf = (list: readonly boolean[]) => (list.length > 0 ? percent(okCount(list), list.length) : null);
  // 最近の結果：最新の 1 枚は途中でもよい。番号が 1〜8・9〜16… の区切りにそろうように、古い方の端を決める
  const resultsFrom = answers.length === 0 ? 1 : Math.max(0, (Math.ceil(answers.length / RESULT_PAGE) - RESULT_PAGES) * RESULT_PAGE) + 1;
  const today = dayStart(now);
  const attempts = attemptsOf(records).filter((a) => activeIds.has(a.problemId));
  const todayCount = attempts.filter((a) => a.at >= today).length;
  // 復習＝その問題の 2 回目からの答え（問題を探すから初めて解いた答えは復習ではない）
  const firstIds = new Set(answeredFirsts.map((a) => a.id));
  const reviews = attempts.filter((a) => !firstIds.has(a.id));
  const tagged = (key: (p: Problem) => string | undefined) =>
    firsts.flatMap((a) => {
      const name = key(activeIds.get(a.problemId)!);
      return name ? [{ name, ok: a.ok }] : [];
    });
  return {
    solved: firsts.length,
    answered: answeredFirsts.length,
    total: state.active.length,
    ok,
    rate: rateOf(answers),
    reviewCount: state.review.length,
    laterCount: state.later.length,
    nextDue: state.nextDue,
    unsolvedCount: state.unsolved.length,
    results: answers.slice(resultsFrom - 1),
    resultsFrom,
    todayCount,
    lastReviewAt: reviews.length > 0 ? reviews[reviews.length - 1].at : null,
    trend: trendOf(answers),
    byKind: rows(tagged((p) => p.kind)),
    byOpening: rows(tagged((p) => p.opening)),
    byLevel: rows(tagged((p) => p.level), LEVEL_ORDER),
  };
}

/** かかった時間の文字（例：「42秒」「1分05秒」） */
export function timeText(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}秒`;
  return `${Math.floor(s / 60)}分${String(s % 60).padStart(2, '0')}秒`;
}
