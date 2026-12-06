// 次の一手の「問題を探す」（v0.75.0）：絞り込み・札の数・続けて解く並び・ここから解いた答えを正答率に入れないこと
import { describe, expect, it } from 'vitest';
import samples from './next-move-samples.json';
import { checkProblems } from '../../src/next-move/problems';
import { stateOf, statsOf, type NextMoveAttempt, type NextMoveRecord } from '../../src/next-move/records';
import { NO_FILTER, pickSearch, searchOf, searchRowsOf } from '../../src/next-move/search';

// 見本 6 問：0 当たりに置く/横歩取り、1 捨て駒/横歩取り、2 中合い/角換わり、3 当たりに置く/相掛かり、4 王手の捨て駒/対抗形、5 捨て駒/雁木
const problems = checkProblems(samples).problems;
const P = (i: number) => problems[i];

const attempt = (problemId: string, at: number, ok: boolean, retry = false): NextMoveAttempt => ({ id: `a-${problemId}-${at}`, problemId, at, ok, ms: 1000, retry });

describe('問題を探す', () => {
  const records: NextMoveRecord[] = [attempt(P(0).id, 1, true), attempt(P(1).id, 2, false), { id: `hide:${P(5).id}`, problemId: P(5).id, at: 3, hidden: true }];
  const all = searchRowsOf(problems, records);

  it('外した問題を除き、問題集の並びと番号。状態は最後の答え（まだ・まちがい・正解）', () => {
    expect(all.map((r) => r.no)).toEqual([1, 2, 3, 4, 5]);
    expect(all.map((r) => r.status)).toEqual(['ok', 'ng', 'new', 'new', 'new']);
  });

  it('戦型・手筋・状態で絞り込む。札の数はほかの絞り込みを当てた数で、0 問の札も残る', () => {
    const r = searchOf(all, { opening: '横歩取り', kind: null, status: null });
    expect(r.rows.map((x) => x.no)).toEqual([1, 2]);
    expect(r.kinds.find((t) => t.name === '当たりに置く')?.count).toBe(1);
    expect(r.kinds.find((t) => t.name === '中合い')?.count).toBe(0);
    expect(r.statusCounts).toEqual({ new: 0, ng: 1, ok: 1 });
    // 戦型の札の数は、戦型の絞り込みを当てない数
    expect(r.openings.find((t) => t.name === '角換わり')?.count).toBe(1);
    expect(searchOf(all, { opening: '横歩取り', kind: '捨て駒', status: 'ng' }).rows.map((x) => x.no)).toEqual([2]);
    expect(searchOf(all, { ...NO_FILTER, status: 'new' }).rows.map((x) => x.no)).toEqual([3, 4, 5]);
  });

  it('札の並びは全部の問題での多い順（選び直しても動かない）', () => {
    const names = searchOf(all, NO_FILTER).kinds.map((t) => t.name);
    expect(names.slice(0, 1)).toEqual(['当たりに置く']);
    expect(searchOf(all, { ...NO_FILTER, opening: '角換わり' }).kinds.map((t) => t.name)).toEqual(names);
  });

  it('続けて解くは一覧の並びで、出したものは飛ばす', () => {
    const f = { ...NO_FILTER, status: 'new' as const };
    expect(pickSearch(all, f, new Set())?.id).toBe(P(2).id);
    expect(pickSearch(all, f, new Set([P(2).id]))?.id).toBe(P(3).id);
    expect(pickSearch(all, f, new Set([P(2).id, P(3).id, P(4).id]))).toBeNull();
  });
});

describe('問題を探すから解いた答えは正答率に入れない（持ち主の判断 2026-12-06）', () => {
  // 0：［問題を解く］で正解、1：問題を探すから初めて解いてまちがい、その後もう一度正解
  const day = (d: number, h = 12) => new Date(2026, 11, d, h).getTime();
  const records: NextMoveRecord[] = [attempt(P(0).id, day(4), true), attempt(P(1).id, day(4, 13), false, true), attempt(P(1).id, day(5), true, true)];

  it('正答率・解いた数・最近の結果・種類別に入らない', () => {
    const s = statsOf(problems, records, day(5, 20));
    expect(s.solved).toBe(1);
    expect(s.answered).toBe(2);
    expect(s.rate).toBe(100);
    expect(s.results).toEqual([true]);
    expect(s.byKind.map((r) => r.name)).toEqual(['当たりに置く']);
  });

  it('解いた問題になり、次の問題には出ず、復習に入る', () => {
    const state = stateOf(problems, records, day(6, 20));
    expect(state.unsolved.map((p) => p.id)).not.toContain(P(1).id);
    expect(statsOf(problems, records.slice(0, 2), day(5, 20)).reviewCount).toBe(1);
  });

  it('最後に復習した日は、その問題の 2 回目からの答え（問題を探すから初めて解いた答えは入れない）', () => {
    expect(statsOf(problems, records.slice(0, 2), day(5, 20)).lastReviewAt).toBeNull();
    expect(statsOf(problems, records, day(5, 20)).lastReviewAt).toBe(day(5));
  });

  it('今日解いた数には入る', () => {
    expect(statsOf(problems, records, day(5, 20)).todayCount).toBe(1);
  });
});
