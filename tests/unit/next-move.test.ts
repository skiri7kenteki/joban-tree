// 次の一手（v0.62.0）：問題の形の確かめ・判定・記録と成績・合わせ方・バックアップ
import { describe, expect, it } from 'vitest';
import bundled from '../../src/data/next-move/problems.json';
import samples from './next-move-samples.json';
import { checkProblems, compareOf, evalLabel, gapOf, judgeMove, lineOf, problemIdOf, problemIssue, type Problem } from '../../src/next-move/problems';
import { sfenKey } from '../../src/shogi/position';
import {
  hiddenIds,
  HISTORY_LIMIT,
  historyOf,
  mergeNextMove,
  newAttemptId,
  nextMoveProblem,
  dayStart,
  dueDay,
  pickAhead,
  pickReview,
  pickUnsolved,
  stateOf,
  statsOf,
  timeText,
  type NextMoveAttempt,
  type NextMoveHide,
  type NextMoveRecord,
} from '../../src/next-move/records';
import { backupToJson, makeBackup, parseBackupJson, type BackupData } from '../../src/tree/backupFile';
import { mergeAll } from '../../src/tree/merge';

// 形と成績の確かめには、手で作った見本 6 問（別解・直前の手・難易度がそろっている）を使う
const problems = checkProblems(samples).problems;
const P = (i: number) => problems[i];

const attempt = (problemId: string, at: number, ok: boolean, patch: Partial<NextMoveAttempt> = {}): NextMoveAttempt => ({
  id: `a-${problemId}-${at}`,
  problemId,
  at,
  ok,
  ms: 1000,
  retry: false,
  ...patch,
});
const hide = (problemId: string, at: number, hidden: boolean): NextMoveHide => ({ id: `hide:${problemId}`, problemId, at, hidden });

describe('同梱の問題', () => {
  const raw = bundled as { sample?: boolean; problems: Problem[] };

  it('どれも形が正しく（飛ばす問題が 0）、数が合う。見本ではない', () => {
    const r = checkProblems(bundled);
    expect(r.skipped).toBe(0);
    expect(r.problems).toHaveLength(raw.problems.length);
    expect(r.problems.length).toBeGreaterThan(50);
    expect(raw.sample).toBeUndefined();
  });

  it('同じ局面（盤・持ち駒・手番）の問題は 2 つ無い', () => {
    expect(new Set(raw.problems.map((p) => sfenKey(p.sfen))).size).toBe(raw.problems.length);
  });

  it('出どころは floodgate・日付・何手目だけ（対局者の名前やファイル名を入れない）', () => {
    for (const p of raw.problems) expect(p.source).toMatch(/^floodgate \d{4}-\d{2}-\d{2} \d+手目$/);
  });
});

describe('問題の形', () => {
  it('テスト用の見本はどれも形が正しい', () => {
    expect(checkProblems(samples).skipped).toBe(0);
    expect(problems).toHaveLength(6);
  });

  it('id は局面（盤・持ち駒・手番）で決まり、手数は入れない', () => {
    const s = P(0).sfen;
    expect(problemIdOf(s)).toBe(P(0).id);
    expect(problemIdOf(s.replace(/\d+$/, '99'))).toBe(P(0).id);
    expect(problemIdOf(s.replace(' w ', ' b '))).not.toBe(P(0).id);
  });

  it('おかしい問題は理由を返し、一覧からは飛ばす', () => {
    const p = P(0);
    expect(problemIssue(p)).toBeNull();
    expect(problemIssue({ ...p, sfen: 'xx' })).toBe('局面');
    expect(problemIssue({ ...p, id: 'p-other' })).toBe('id');
    expect(problemIssue({ ...p, answer: '5e5d' })).toBe('正解');
    expect(problemIssue({ ...p, pv: ['7g7f'] })).toBe('本線');
    expect(problemIssue({ ...p, pv: [p.answer, '1a1b'] })).toBe('本線');
    expect(problemIssue({ ...p, miss: [{ ...p.miss![0], pv: ['1a1b'] }] })).toBe('咎め方');
    expect(problemIssue({ ...p, miss: [p.miss![0], p.miss![0]] })).toBe('惜しい手');
    expect(problemIssue({ ...p, miss: [] })).toBe('惜しい手');
    expect(problemIssue({ ...p, miss: p.miss![0] })).toBe('惜しい手');
    expect(problemIssue({ ...p, kind: '' })).toBe('種類');
    const r = checkProblems([p, { ...p }, { ...p, sfen: 'xx' }]);
    expect(r.problems).toHaveLength(1);
    expect(r.skipped).toBe(2);
  });

  it('判定：正解と別解・惜しい手・ほかの手', () => {
    const p = problems.find((x) => x.alt && x.miss)!;
    expect(judgeMove(p, p.answer)).toBe('correct');
    expect(judgeMove(p, p.alt![0])).toBe('correct');
    expect(judgeMove(p, p.miss![0].move)).toBe('miss');
    // 惜しい手が 2 つあるときは、どちらも惜しい手
    const second = { move: '1c1d', eval: -300, pv: ['1c1d'] };
    expect(judgeMove({ ...p, miss: [...p.miss!, second] }, second.move)).toBe('miss');
    expect(judgeMove(p, '1g1f')).toBe('wrong');
  });

  it('手順をたどる：局面の数は手数＋1。直前の手から「同」が付く', () => {
    const p = problems.find((x) => x.opening === '横歩取り' && x.last === '2b3c')!;
    const line = lineOf(p.sfen, p.miss![0].pv, p.last);
    expect(line.sfens).toHaveLength(p.miss![0].pv.length + 1);
    expect(line.texts[0]).toContain('同');
  });

  it('評価値は ＋／− を付ける', () => {
    expect(evalLabel(120)).toBe('+120');
    expect(evalLabel(-80)).toBe('−80');
    expect(evalLabel(0)).toBe('±0');
    expect(evalLabel(29999)).toBe('+29999');
    expect(evalLabel(35281)).toBe('勝勢');
    expect(evalLabel(-99986)).toBe('敗勢');
  });
});

describe('手の比べ（答えの画面）', () => {
  const base: Problem = {
    ...P(0),
    answer: 'a',
    answerEval: -200,
    miss: [
      { move: 'c', eval: -900, pv: ['c'] },
      { move: 'b', eval: -668, pv: ['b'] },
    ],
    alt: ['d'],
  };
  const brief = (p: Problem) => compareOf(p).map((r) => [r.move, r.eval, r.kind, r.mine, r.line]);

  it('正解と惜しい手を評価値の高い順に。惜しい手の line は咎め方の番号', () => {
    expect(brief(base)).toEqual([
      ['a', -200, 'answer', false, 'main'],
      ['b', -668, 'miss', false, 1],
      ['c', -900, 'miss', false, 0],
    ]);
  });

  it('指した手の行に「あなた」の印。答えを見たとき（手が無い）は行を足さない', () => {
    expect(compareOf(base, 'a').map((r) => r.mine)).toEqual([true, false, false]);
    expect(compareOf(base, 'c').map((r) => r.mine)).toEqual([false, false, true]);
    expect(compareOf(base, undefined)).toHaveLength(3);
  });

  it('ほかの手と別解は、いちばん下に評価値も手順も無い行', () => {
    for (const mine of ['x', 'd']) {
      const rows = compareOf(base, mine);
      expect(rows).toHaveLength(4);
      expect(rows[3]).toEqual({ move: mine, kind: 'mine', mine: true });
    }
  });

  it('惜しい手が無い問題は正解の行だけで、差も無い', () => {
    expect(brief({ ...base, miss: undefined })).toEqual([['a', -200, 'answer', false, 'main']]);
    expect(gapOf({ ...base, miss: undefined })).toBeNull();
  });

  it('2番目との差は、惜しい手の評価値のいちばん高いものとの差', () => {
    expect(gapOf(base)).toBe(468);
  });

  it('勝勢・敗勢が絡むときと、差が正でないときは差を出さない', () => {
    expect(gapOf({ ...base, answerEval: 35281 })).toBeNull();
    expect(gapOf({ ...base, answerEval: -2, miss: [{ move: 'b', eval: -99986, pv: ['b'] }] })).toBeNull();
    expect(gapOf({ ...base, answerEval: -700 })).toBeNull();
  });
});

describe('記録と成績', () => {
  /** 2026 年 12 月 d 日の h 時（端末の日付） */
  const day = (d: number, h = 12) => new Date(2026, 11, d, h).getTime();

  it('まだ解いていない問題・今日の復習・外した問題', () => {
    const recs: NextMoveRecord[] = [
      attempt(P(0).id, day(1, 10), false),
      attempt(P(1).id, day(1, 11), false),
      attempt(P(2).id, day(1, 12), true),
      attempt(P(3).id, day(1, 9), false),
      hide(P(5).id, day(1, 13), true),
    ];
    const s = stateOf(problems, recs, day(2, 8));
    expect(s.unsolved.map((p) => p.id)).toEqual([P(4).id]);
    // まちがいは翌日から（同じ予定日なら、解いた時刻の古い順）。正解はまだ先
    expect(s.review.map((p) => p.id)).toEqual([P(3).id, P(0).id, P(1).id]);
    expect(s.later.map((p) => p.id)).toEqual([P(2).id]);
    expect(s.nextDue).toBe(dayStart(day(15)));
    expect(s.hidden.map((p) => p.id)).toEqual([P(5).id]);
    expect(pickUnsolved(s, new Set())?.id).toBe(P(4).id);
    expect(pickUnsolved(s, new Set([P(4).id]))).toBeNull();
    // 続けて解いている間は、出した問題を続けて出さない
    expect(pickReview(s, new Set([P(3).id]))?.id).toBe(P(0).id);
    expect(pickReview(s, new Set(s.review.map((p) => p.id)))).toBeNull();
  });

  it('予定日は日付で数える：まちがいは 1 日後、正解は 14 日後', () => {
    const night = attempt(P(0).id, day(1, 23), false);
    expect(dueDay(night)).toBe(dayStart(day(2)));
    expect(stateOf(problems, [night], day(1, 23)).review).toEqual([]);
    expect(stateOf(problems, [night], day(2, 0)).review.map((p) => p.id)).toEqual([P(0).id]);
    const ok = attempt(P(0).id, day(1, 23), true);
    expect(dueDay(ok)).toBe(dayStart(day(15)));
    expect(stateOf(problems, [ok], day(14, 23)).review).toEqual([]);
    expect(stateOf(problems, [ok], day(15, 0)).review).toHaveLength(1);
  });

  it('復習の答え（retry）で予定日が変わる。予定日の古い順。外した問題と問題集に無い問題は入らない', () => {
    const recs: NextMoveRecord[] = [
      attempt(P(0).id, day(1), false),
      attempt(P(1).id, day(3), false),
      attempt(P(2).id, day(2), false),
      attempt(P(3).id, day(1), false),
      attempt('p-gone', day(1), false),
      hide(P(3).id, day(1, 13), true),
    ];
    expect(stateOf(problems, recs, day(5)).review.map((p) => p.id)).toEqual([P(0).id, P(2).id, P(1).id]);
    const after = stateOf(problems, [...recs, attempt(P(0).id, day(5), true, { retry: true }), attempt(P(2).id, day(5), false, { retry: true })], day(5, 15));
    expect(after.review.map((p) => p.id)).toEqual([P(1).id]);
    expect(after.later.map((p) => p.id)).toEqual([P(2).id, P(0).id]);
    expect(after.nextDue).toBe(dayStart(day(6)));
  });

  it('先に復習：予定日の近い順。今日答えた問題は後ろに回し、ほかに無ければ出す', () => {
    const recs: NextMoveRecord[] = [
      attempt(P(0).id, day(3), true),
      attempt(P(1).id, day(1), true),
      attempt(P(2).id, day(5, 9), false),
    ];
    const s = stateOf(problems, recs, day(5, 12));
    expect(s.review).toEqual([]);
    const seen = new Set<string>();
    const order: string[] = [];
    for (let p = pickAhead(s, seen, day(5, 12)); p; p = pickAhead(s, seen, day(5, 12))) {
      seen.add(p.id);
      order.push(p.id);
    }
    expect(order).toEqual([P(1).id, P(0).id, P(2).id]);
  });

  it('正答率は初めて解いたときの答え。復習は入れない。外した問題は数えない', () => {
    const recs: NextMoveRecord[] = [
      attempt(P(0).id, 1, false, { ms: 4000 }),
      attempt(P(1).id, 2, true, { ms: 2000 }),
      attempt(P(0).id, 3, true, { retry: true }),
      attempt(P(5).id, 4, true),
      hide(P(5).id, 5, true),
    ];
    const st = statsOf(problems, recs);
    expect(st.solved).toBe(2);
    expect(st.total).toBe(problems.length - 1);
    expect(st.rate).toBe(50);
    expect(st.results).toEqual([false, true]);
    expect(st.resultsFrom).toBe(1);
    expect(st.byKind.reduce((n, r) => n + r.total, 0)).toBe(2);
  });

  it('今の問題集に無い問題（入れかえた見本など）の記録は数えない', () => {
    const st = statsOf(problems, [attempt('p-gone', 1, true)]);
    expect(st.solved).toBe(0);
    expect(st.rate).toBeNull();
    expect(st.results).toEqual([]);
  });

  it('難易度別は難易度のある問題だけ、やさしい→ふつう→むずかしいの順', () => {
    const recs = problems.map((p, i) => attempt(p.id, i, i % 2 === 0));
    const names = statsOf(problems, recs).byLevel.map((r) => r.name);
    expect(names).toEqual(['やさしい', 'ふつう', 'むずかしい'].filter((n) => names.includes(n)));
    expect(statsOf(problems, recs).byLevel.reduce((n, r) => n + r.total, 0)).toBe(problems.filter((p) => p.level).length);
  });

  /** n 問を順に初めて解いた記録（ok で正誤を決める） */
  const solvedInOrder = (n: number, ok: (i: number) => boolean) => {
    const list: Problem[] = Array.from({ length: n }, (_, i) => ({ ...P(0), id: `r${i}` }));
    return { list, recs: list.map((p, i) => attempt(p.id, i, ok(i))) };
  };

  it('最近の結果は初めての答えだけ。8問ずつの区切りにそろえて 5枚（40問）まで', () => {
    // 43 問：区切りは 1〜8・9〜16…。最新の 41〜43 は途中の 1 枚で、古い方は 9 問目から
    const { list, recs } = solvedInOrder(43, (i) => i % 3 !== 0);
    const reviews = list.map((p, i) => attempt(p.id, 100 + i, false, { retry: true }));
    const st = statsOf(list, [...recs, ...reviews]);
    expect(st.resultsFrom).toBe(9);
    expect(st.results).toHaveLength(35);
    expect(st.results[0]).toBe(8 % 3 !== 0);
    // 40 問ちょうどなら 1 問目から 40 問
    const full = statsOf(list, recs.slice(0, 40));
    expect([full.resultsFrom, full.results.length]).toEqual([1, 40]);
    // 41 問なら 9 問目から（最新の 1 枚は 41 問目だけ）
    const over = statsOf(list, recs.slice(0, 41));
    expect([over.resultsFrom, over.results.length]).toEqual([9, 33]);
  });

  it('今日解いた数は、今日の初めての答えと復習を合わせる。外した問題は数えない', () => {
    const day = (d: number, h = 12) => new Date(2026, 11, d, h).getTime();
    const recs: NextMoveRecord[] = [
      attempt(P(0).id, day(4, 22), true),
      attempt(P(1).id, day(5, 1), false),
      attempt(P(0).id, day(5, 9), true, { retry: true }),
      attempt(P(2).id, day(5, 10), true),
      hide(P(2).id, day(5, 11), true),
    ];
    expect(statsOf(problems, recs, day(5, 20)).todayCount).toBe(2);
    expect(statsOf(problems, recs, day(6, 8)).todayCount).toBe(0);
    // 最後に復習した日時は、初めてでない答えのいちばん新しいもの
    expect(statsOf(problems, recs, day(5, 20)).lastReviewAt).toBe(day(5, 9));
    expect(statsOf(problems, recs.slice(0, 2)).lastReviewAt).toBeNull();
  });

  it('正答率の移り変わりは、初めての答えを解いた順に 20問ずつ（最後は途中）', () => {
    const { list, recs } = solvedInOrder(45, (i) => i < 20 || i >= 40);
    // 記録の並びが逆でも、解いた日時の順に分ける
    expect(statsOf(list, [...recs].reverse()).trend).toEqual([
      { from: 1, ok: 20, total: 20 },
      { from: 21, ok: 0, total: 20 },
      { from: 41, ok: 5, total: 5 },
    ]);
    expect(statsOf(list, []).trend).toEqual([]);
  });

  it('外した印は新しい方（戻すと出題に戻る）', () => {
    expect(hiddenIds([hide('a', 1, true), hide('a', 2, false)]).has('a')).toBe(false);
    expect(hiddenIds([hide('a', 2, true), hide('a', 1, false)]).has('a')).toBe(true);
  });

  it('時間の文字と記録の id', () => {
    expect(timeText(42_300)).toBe('42秒');
    expect(timeText(65_000)).toBe('1分05秒');
    expect(newAttemptId(1000, () => 0.5)).toMatch(/^a-rs-[0-9a-z]{6}$/);
  });
});

describe('解いた履歴', () => {
  it('問題ごとに 1 件、最後に解いた日時の新しい順。回数・正解の数・最後の答え', () => {
    const rows = historyOf(problems, [
      attempt(P(0).id, 1, false),
      attempt(P(1).id, 2, true),
      attempt(P(2).id, 3, true),
      attempt(P(0).id, 4, true, { retry: true }),
      attempt(P(2).id, 5, false, { retry: true }),
    ]);
    expect(rows.map((r) => r.problem.id)).toEqual([P(2).id, P(0).id, P(1).id]);
    expect(rows.map((r) => [r.tries, r.okCount])).toEqual([[2, 1], [2, 1], [1, 1]]);
    // 絞り込みは、最後に解いたときの答えで分ける
    expect(rows.map((r) => r.last.ok)).toEqual([false, true, true]);
  });

  it('外した問題と、今の問題集に無い問題は出さない', () => {
    const rows = historyOf(problems, [attempt(P(0).id, 1, true), attempt(P(1).id, 2, true), attempt('p-gone', 3, true), hide(P(1).id, 4, true)]);
    expect(rows.map((r) => r.problem.id)).toEqual([P(0).id]);
    expect(historyOf(problems, [])).toEqual([]);
  });

  it('直近 50問で切る（古い方を出さない）', () => {
    const many: Problem[] = Array.from({ length: 60 }, (_, i) => ({ ...P(0), id: `x${i}` }));
    const rows = historyOf(many, many.map((p, i) => attempt(p.id, i, true)));
    expect(HISTORY_LIMIT).toBe(50);
    expect(rows).toHaveLength(50);
    expect([rows[0].problem.id, rows[49].problem.id]).toEqual(['x59', 'x10']);
  });
});

describe('合わせる・バックアップ', () => {
  const empty = (patch: Partial<BackupData> = {}): BackupData => ({ studies: [], trees: [], reviews: [], templates: [], games: [], practice: [], positions: [], deleted: [], prefs: {}, ...patch });

  it('答えの記録は id で足すだけ（消さない）。外した印は新しい方。どちら向きでも同じ・2 回目で変わらない', () => {
    const a: NextMoveRecord[] = [attempt('p1', 1, true), hide('p2', 5, true)];
    const b: NextMoveRecord[] = [attempt('p1', 1, true), attempt('p3', 2, false), hide('p2', 7, false)];
    const ab = mergeNextMove([a, b]);
    expect(ab).toEqual(mergeNextMove([b, a]));
    expect(ab.filter((r) => !('hidden' in r))).toHaveLength(2);
    expect(hiddenIds(ab).has('p2')).toBe(false);
    expect(mergeNextMove([ab, a])).toEqual(ab);
  });

  it('同期の合わせ方に入る（記録の無い古いファイルとも合わせられる）', () => {
    const local = empty({ nextMove: [attempt('p1', 1, true)] });
    const old = empty();
    delete (old as Partial<BackupData>).nextMove;
    const other = empty({ nextMove: [attempt('p2', 2, false)] });
    const r = mergeAll(local, [old, other]);
    expect(r.data.nextMove?.map((x) => x.id).sort()).toEqual(['a-p1-1', 'a-p2-2']);
    expect(r.summary.nextMove).toEqual({ added: 1, updated: 0, removed: 0 });
  });

  it('バックアップに入れて読み戻せる。おかしい記録のあるファイルは断る', () => {
    const data = empty({ nextMove: [attempt('p1', 1, true, { move: '7g7f' }), hide('p2', 3, true)] });
    const parsed = parseBackupJson(backupToJson(makeBackup(data, 1, '0.62.0')));
    expect(parsed.ok && parsed.file.data.nextMove).toEqual(data.nextMove);
    expect(parsed.ok && parsed.unknownKinds).toEqual([]);
    const bad = parseBackupJson(backupToJson(makeBackup(empty({ nextMove: [{ id: 'x', problemId: 'p', at: 1 } as never] }), 1, '0.62.0')));
    expect(bad.ok).toBe(false);
    // 前の版のファイル（記録なし）は空として読む
    const oldFile = parseBackupJson(backupToJson(makeBackup(empty(), 1, '0.61.1')));
    expect(oldFile.ok && (oldFile.file.data.nextMove ?? [])).toEqual([]);
  });

  it('記録 1 件の形', () => {
    expect(nextMoveProblem(attempt('p', 1, true))).toBeNull();
    expect(nextMoveProblem(hide('p', 1, true))).toBeNull();
    expect(nextMoveProblem({ ...hide('p', 1, true), id: 'hide:q' })).toBe('外した印');
    expect(nextMoveProblem({ ...attempt('p', 1, true), ms: -1 })).toBe('答え');
  });
});
