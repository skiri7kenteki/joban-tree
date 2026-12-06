// 次の一手を解く画面（#/next-move/play〔まだ解いていない問題から無作為に続けて〕・#/next-move/review〔今日の復習を予定日の古い順に続けて〕・
// #/next-move/ahead〔予定日の前の問題を先に復習〕・
// #/next-move/problem/<問題の id>〔解いた履歴から、その 1 問だけ。v0.64.0〕・
// #/next-move/search/play〔問題を探すで絞り込んだ問題を一覧の並びで続けて〕・#/next-move/search/problem/<問題の id>〔問題を探すから 1 問。v0.75.0〕）。v0.62.0〜。
// 持ち主と決めたこと 2026-12-03：
// - 解く前は種類・戦型・難易度を出さない。ヒントは無い。経過時間は小さく出すだけ（制限なし）
// - 盤で 1 手指して答える。正解（answer か alt）・惜しい手（miss のどれか。まちがい）・ほかの手（まちがい）。操作バーの真ん中の［答えを見る］もまちがい
// - 直前の手は盤の色で分かるので、文字では出さない（持ち主の判断 2026-12-05）
// - 答えの画面（正解のときも同じ。すぐ次へは進まない）：手の比べ（正解と惜しい手を評価値と差つきで。押すとその手順）・札（種類・戦型・難易度）。
//   本線か咎め方を ‹ › でたどる。解説の文章は出さない
// - 盤は手番の側が手前（後手番の問題は後手が手前。答えの画面で手順をたどっても向きは変えない。持ち主の判断 2026-12-04）
// - 1 回答えるごとに記録（src/app/nextMove.ts）
// - 盤の画面の決まり（DESIGN.md「画面の決まり」の 3）：1 画面に収める。盤の大きさは決まった高さ（CARD_NEED）を下に残して決める（カードの中身で変えない）

import type { ComponentChildren } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { ResultMark } from '../components/ResultMark';
import { Board } from '../components/Board';
import { MoveBar } from '../components/MoveBar';
import { PromotionBox, useMoveInput } from '../components/useMoveInput';
import { compareOf, evalLabel, gapOf, judgeMove, lineOf, type CompareRow, type Line, type Problem, type Verdict } from '../next-move/problems';
import { pickAhead, pickReview, pickUnsolved, stateOf, timeText, type NextMoveState } from '../next-move/records';
import { pickSearch, searchOf, searchRowsOf } from '../next-move/search';
import { moveText, sideToMove } from '../shogi/position';
import { boardFitProps, measureFitFrame, useBoardFit } from './boardFit';
import { ensureNextMove, ensureProblems, nextMoveRecords, problemSet, saveAttempt, searchFilter } from './nextMove';
import { gameDate } from './GamesScreen';
import { backTo, go } from './router';

/**
 * play＝まだ解いていない問題を続けて、review＝今日の復習、ahead＝先に復習（予定日の前）、
 * one＝解いた履歴（from が 'search' なら問題を探す）から選んだ 1 問、search＝問題を探すで絞り込んだ問題を続けて
 */
export type NextMoveMode = 'play' | 'review' | 'ahead' | 'one' | 'search';

/** 解く画面の見出し */
const LABELS: Record<NextMoveMode, string> = { play: '次の一手は？', review: '復習', ahead: '先に復習', one: '次の一手は？', search: '次の一手は？' };

/** ‹ の戻り先（文字と画面） */
interface Back {
  label: string;
  path: string;
}

const TAB_BACK: Back = { label: '次の一手', path: '/next-move' };
const HISTORY_BACK: Back = { label: '解いた履歴', path: '/next-move/history' };
const SEARCH_BACK: Back = { label: '問題を探す', path: '/next-move/search' };

/** 出し方ごとの戻り先（履歴から＝解いた履歴、問題を探すから＝問題を探す、ほか＝タブ） */
function backOf(mode: NextMoveMode, from?: 'search'): Back {
  if (mode === 'search' || from === 'search') return SEARCH_BACK;
  return mode === 'one' ? HISTORY_BACK : TAB_BACK;
}

/** 答えの画面でたどる手順（手の比べのどの行を見ているか。'main'＝本線、数字＝惜しい手の何番目の咎め方） */
type View = NonNullable<CompareRow['line']>;

/** 盤の下の一覧の枠に残す高さ（px。v0.64.0 のカードの高さ。増やすと盤が小さくなるので増やさない＝持ち主の判断 2026-12-04）。解く前も答えの後も同じ */
const CARD_NEED = 176;

export function NextMovePlayScreen({ mode, problemId, from }: { mode: NextMoveMode; problemId?: string; from?: 'search' }) {
  const back = backOf(mode, from);
  const set = problemSet.value;
  const records = nextMoveRecords.value;
  const [error, setError] = useState('');
  /** 今続けて解いている間に出した問題（同じ問題を続けては出さない） */
  const seen = useRef(new Set<string>());
  /** 今の問題（null は残りなし。undefined はまだ選んでいない） */
  const [current, setCurrent] = useState<Problem | null | undefined>(undefined);
  /** 何問目か */
  const [count, setCount] = useState(0);

  useEffect(() => {
    const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
    ensureProblems().catch(fail);
    ensureNextMove().catch(fail);
  }, []);

  /** 次の 1 問を選ぶ（今の記録から） */
  function pickNext(): Problem | null {
    const state = stateOf(problemSet.value?.problems ?? [], nextMoveRecords.value ?? []);
    // 履歴から：id で 1 問に決める（問題集に無い・外してあるときは null）
    if (mode === 'one') return state.active.find((q) => q.id === problemId) ?? null;
    // 問題を探すから続けて：今の絞り込みの問題を一覧の並びで
    const pick = mode === 'review' ? pickReview : mode === 'ahead' ? pickAhead : pickUnsolved;
    const p = mode === 'search' ? pickSearch(searchRowsOf(problemSet.value?.problems ?? [], nextMoveRecords.value ?? []), searchFilter.value, seen.current) : pick(state, seen.current);
    if (p) seen.current.add(p.id);
    return p;
  }

  useEffect(() => {
    if (current !== undefined || !set || !records) return;
    setCurrent(pickNext());
    setCount(1);
  }, [set, records]);

  if (error) return <p class="status-ng">{error}</p>;
  if (!set || !records || current === undefined) return <p class="muted">読み込み中…</p>;
  /** 解き終えた画面の主なボタン：別の出し方ならその画面へ。今と同じ出し方（日をまたいで復習がまた入った）なら、ここで始め直す */
  function resume(next: 'review' | 'ahead') {
    if (next !== mode) {
      go(`/next-move/${next}`);
      return;
    }
    seen.current.clear();
    setCurrent(pickNext());
    setCount(1);
  }

  if (current === null) {
    if (mode === 'one') return <Missing back={back} label={from === 'search' ? '問題を探す' : '履歴から'} />;
    if (mode === 'search') return <SearchFinished />;
    return <Finished mode={mode} onContinue={resume} />;
  }
  return (
    <ProblemView
      key={`${count}:${current.id}`}
      problem={current}
      mode={mode}
      back={back}
      count={count}
      rest={restOf(mode, seen.current)}
      onNext={() => {
        if (mode === 'one') {
          backTo(back.path);
          return;
        }
        setCurrent(pickNext());
        setCount(count + 1);
      }}
    />
  );
}

/** 見出しの「（あと n問）」の数（今日の復習と、問題を探すから続けて解くときだけ。ほかは null） */
function restOf(mode: NextMoveMode, seen: ReadonlySet<string>): number | null {
  const problems = problemSet.value?.problems ?? [];
  const records = nextMoveRecords.value ?? [];
  if (mode === 'review') return stateOf(problems, records).review.filter((p) => !seen.has(p.id)).length;
  if (mode === 'search') return searchOf(searchRowsOf(problems, records), searchFilter.value).rows.filter((r) => !seen.has(r.problem.id)).length;
  return null;
}

/** 見出し：‹、小さい文字で画面の種類、大きい明朝で名前。‹ の戻り先は back（初めは次の一手のタブ） */
function Header({ kicker, label, back = TAB_BACK }: { kicker: string; label: string; back?: Back }) {
  return (
    <div class="screen-header">
      <button type="button" class="btn btn-ghost btn-back" aria-label={`‹ ${back.label}`} data-testid="nm-back" onClick={() => backTo(back.path)}>
        ‹<span class="back-text"> {back.label}</span>
      </button>
      <h1 class="tree-title book-title" data-testid="nm-title">
        <span class="book-kicker">{kicker}</span>
        <span class="book-label">{label}</span>
      </h1>
    </div>
  );
}

/** 出す問題が無いとき（解き終えた）。続けて解けるものがあれば、主なボタンで続ける */
function Finished({ mode, onContinue }: { mode: NextMoveMode; onContinue: (next: 'review' | 'ahead') => void }) {
  const state = stateOf(problemSet.value?.problems ?? [], nextMoveRecords.value ?? []);
  return (
    <>
      <Header kicker="次の一手" label={mode === 'play' ? '問題' : LABELS[mode]} />
      <div class="card nm-finished" data-testid="nm-finished">
        {mode === 'play' ? <p>全部の問題を解きました。</p> : <p>{mode === 'review' ? '今日の復習は終わりました。' : 'ひと通り復習しました。'}</p>}
        {mode !== 'play' && state.nextDue !== null && (
          <p class="muted num" data-testid="nm-finished-next">
            次は {gameDate(state.nextDue)}
          </p>
        )}
        {mode !== 'ahead' && <ContinueButton state={state} onContinue={onContinue} />}
        {mode === 'play' ? (
          <button type="button" class="text-link" data-testid="nm-finished-stats" onClick={() => go('/next-move/stats')}>
            成績を見る ›
          </button>
        ) : (
          <button type="button" class="btn btn-wide" data-testid="nm-finished-tab" onClick={() => backTo('/next-move')}>
            タブに戻る
          </button>
        )}
      </div>
    </>
  );
}

/** 解き終えた画面の主なボタン：今日の復習があれば復習、無ければ先に復習（どちらも無ければ出さない） */
function ContinueButton({ state, onContinue }: { state: NextMoveState; onContinue: (next: 'review' | 'ahead') => void }) {
  const review = state.review.length;
  if (review === 0 && state.later.length === 0) return null;
  return (
    <button type="button" class="btn btn-primary btn-wide" data-testid="nm-finished-continue" onClick={() => onContinue(review > 0 ? 'review' : 'ahead')}>
      {review > 0 ? `復習する（${review}問）` : '先に復習する'}
    </button>
  );
}

/** 問題を探すから続けて解いて、絞り込んだ問題が無くなったとき */
function SearchFinished() {
  return (
    <>
      <Header kicker="次の一手" label="問題を探す" back={SEARCH_BACK} />
      <div class="card nm-finished" data-testid="nm-finished">
        <p>絞り込んだ問題をひと通り解きました。</p>
        <button type="button" class="btn btn-primary btn-wide" data-testid="nm-finished-search" onClick={() => backTo(SEARCH_BACK.path)}>
          一覧に戻る
        </button>
      </div>
    </>
  );
}

/** 履歴（問題を探す）から開いた問題が無いとき（問題集に無い・外してある） */
function Missing({ back, label }: { back: Back; label: string }) {
  return (
    <>
      <Header kicker="次の一手" label={label} back={back} />
      <div class="card nm-finished" data-testid="nm-missing">
        <p>この問題はありません。</p>
        <button type="button" class="btn btn-primary btn-wide" data-testid="nm-missing-back" onClick={() => backTo(back.path)}>
          {back === SEARCH_BACK ? '一覧に戻る' : '履歴に戻る'}
        </button>
      </div>
    </>
  );
}

/** 答えたあとの様子 */
interface Answered {
  verdict: Verdict | 'gaveup';
  /** 指した手（答えを見たときは無し） */
  move?: string;
  ms: number;
}

/** 経過時間を 1 秒ごとに数える（止めたら止まる） */
function useElapsed(startAt: number, stopped: boolean): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (stopped) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [stopped]);
  return Math.max(0, now - startAt);
}

function ProblemView({
  problem,
  mode,
  back,
  count,
  rest,
  onNext,
}: {
  problem: Problem;
  mode: NextMoveMode;
  back: Back;
  count: number;
  rest: number | null;
  onNext: () => void;
}) {
  const [startAt] = useState(() => Date.now());
  const [answered, setAnswered] = useState<Answered | null>(null);
  const [saveError, setSaveError] = useState('');
  /** 答えの画面で見ている行（惜しい手でまちがえたら、初めはその咎め方） */
  const [view, setView] = useState<View>('main');
  const [step, setStep] = useState(0);
  const [flash, setFlash] = useState(false);
  const elapsed = useElapsed(startAt, answered !== null);

  const mainLine = lineOf(problem.sfen, problem.pv, problem.last);
  const line: Line = view === 'main' ? mainLine : lineOf(problem.sfen, problem.miss![view].pv, problem.last);
  const turn = sideToMove(problem.sfen);
  const turnText = turn === 'black' ? '☗ 先手番' : '☖ 後手番';
  const text = (usi: string) => {
    try {
      return moveText(problem.sfen, usi, problem.last);
    } catch {
      return usi;
    }
  };

  async function answer(verdict: Verdict | 'gaveup', move?: string) {
    const ms = Date.now() - startAt;
    setAnswered({ verdict, ...(move ? { move } : {}), ms });
    if (verdict === 'miss') {
      setView(problem.miss!.findIndex((m) => m.move === move));
      setStep(1);
    } else if (verdict === 'correct') {
      setView('main');
      setStep(1);
      setFlash(true);
    } else {
      // ほかの手・答えを見た：盤は問題の局面に戻し、正解の手順を ‹ › でたどる
      setView('main');
      setStep(0);
    }
    try {
      // 正答率に数えるのは［問題を解く］（play）で初めて解いた答えだけ。復習・履歴から・問題を探すからは retry（持ち主の判断 2026-12-06）
      await saveAttempt({ problemId: problem.id, at: Date.now(), ok: verdict === 'correct', ms, ...(move ? { move } : {}), retry: mode !== 'play' });
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    }
  }

  const input = useMoveInput(problem.sfen, (move) => void answer(judgeMove(problem, move.usi), move.usi), answered === null);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(false), 700);
    return () => clearTimeout(timer);
  }, [flash]);

  // 別解で正解したときも、盤は正解（answer）の本線をたどる（手の比べに「別解」の行）
  const shownSfen = answered ? line.sfens[step] : problem.sfen;
  const shownLast = answered ? (step > 0 ? line.moves[step - 1] : problem.last) : problem.last;
  const total = line.moves.length;

  const jump = (n: number) => {
    setFlash(false);
    setStep(Math.max(0, Math.min(total, n)));
  };

  /** 手の比べの行を押した：その手順の 1 手目から */
  const showLine = (next: View) => {
    setFlash(false);
    setView(next);
    setStep(1);
  };

  // 左右スワイプ：右へ払うと 1 手戻る、左へ払うと 1 手進む（定跡帳と同じ）
  const touch = useRef<{ x: number; y: number } | null>(null);
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    touch.current = { x: t.clientX, y: t.clientY };
  };
  const onTouchEnd = (e: TouchEvent) => {
    const s = touch.current;
    touch.current = null;
    if (!s || !answered) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    jump(step + (dx > 0 ? -1 : 1));
  };

  const boardRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  // 盤の大きさは、カードの中身ではなく決まった高さから決める（解く前と答えの後で変わらない）
  const boardFit = useBoardFit(boardRef, (board) => (frameRef.current ? measureFitFrame(board, frameRef.current, CARD_NEED) : null));

  const ok = answered?.verdict === 'correct';
  const fromSearch = back === SEARCH_BACK;
  const kicker = mode === 'one' ? (fromSearch ? '問題を探す' : '履歴から') : `${fromSearch ? '問題を探す' : '次の一手'} ${count}問目${rest !== null ? `（あと ${rest}問）` : ''}`;

  return (
    <div class="board-screen nm-board-screen">
      <Header kicker={kicker} label={LABELS[mode]} back={back} />

      <div class="study-head">
        <p class="study-title study-title-line practice-head nm-head" data-testid="nm-head">
          {!answered ? (
            <strong data-testid="nm-turn">{turnText}</strong>
          ) : ok ? (
            <span class="nm-result ok" data-testid="nm-result" data-ok="1">
              <ResultMark ok />
              正解
            </span>
          ) : (
            <span class="nm-result ng" data-testid="nm-result" data-ok="0">
              × {answered.move ? `${text(answered.move)} はまちがい` : '答えを見ました'}
            </span>
          )}
          <span class="nm-time muted num" data-testid="nm-time">
            {timeText(answered ? answered.ms : elapsed)}
          </span>
        </p>
      </div>

      <div class="tree-layout study-layout">
        <div class="board-col">
          <div ref={boardRef} {...boardFitProps(boardFit, 'tree-board')} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} data-testid="nm-board" data-problem={problem.id}>
            <Board sfen={shownSfen} lastMove={shownLast} selection={answered ? null : input.selection} onSquare={input.onSquare} onHand={input.onHand} flash={flash} flipped={turn === 'white'} />
            <PromotionBox input={input} />
          </div>
          {answered ? (
            <MoveBar
              ids={{ bar: 'nm-nav', first: 'nm-first', prev: 'nm-prev', center: 'nm-position', next: 'nm-next-move', last: 'nm-last' }}
              onFirst={() => jump(0)}
              onPrev={() => jump(step - 1)}
              onNext={() => jump(step + 1)}
              onLast={() => jump(total)}
              canPrev={step > 0}
              canNext={step < total}
              firstLabel="問題の局面へ"
            >
              <span data-testid="nm-line">
                {view === 'main' ? '正解' : '咎め方'} {step}／{total}手
              </span>
            </MoveBar>
          ) : (
            // 解いている間は、操作バーの場所に白地に縁の［答えを見る］だけ（黒い塗りは前に進む操作だけ。高さはバーと同じで盤を動かさない）
            <div class="nm-ask-bar" data-testid="nm-nav">
              <button
                type="button"
                class="btn btn-wide nm-giveup"
                data-testid="nm-giveup"
                onClick={() => {
                  input.clear();
                  void answer('gaveup');
                }}
              >
                答えを見る
              </button>
            </div>
          )}
        </div>

        <div class="tree-side board-frame" ref={frameRef}>
          <section class="card review-prompt nm-card" data-testid="nm-card" data-phase={answered ? 'answer' : 'ask'}>
            {!answered ? (
              <p class="muted">盤で指して答える</p>
            ) : (
              <AnswerCard
                problem={problem}
                answered={answered}
                text={text}
                view={view}
                onView={showLine}
                saveError={saveError}
                nextLabel={mode !== 'one' ? '次の問題へ' : fromSearch ? '一覧に戻る' : '履歴に戻る'}
                onNext={onNext}
              />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/** 答えのカード：手の比べ・札・ボタン（解説の文章は出さない） */
function AnswerCard({
  problem,
  answered,
  text,
  view,
  onView,
  saveError,
  nextLabel,
  onNext,
}: {
  problem: Problem;
  answered: Answered;
  text: (usi: string) => string;
  /** 今たどっている手順 */
  view: View;
  /** 手の比べの行を押した */
  onView: (view: View) => void;
  saveError: string;
  /** 主なボタンの文字（続けて解くときは次の問題へ、履歴からは履歴に戻る） */
  nextLabel: string;
  onNext: () => void;
}) {
  const ok = answered.verdict === 'correct';

  return (
    <>
      <CompareList problem={problem} myMove={answered.move} text={text} view={view} onView={onView}>
        <p class="nm-tags">
          <span class="kind-tag" data-testid="nm-kind">
            {problem.kind}
          </span>
          <span class="kind-tag" data-testid="nm-opening">
            {problem.opening}
          </span>
          {problem.level && <span class="kind-tag">{problem.level}</span>}
          {/* 次にいつ出るか（日数は records.ts の REVIEW_DAYS_OK・REVIEW_DAYS_WRONG） */}
          <span class={ok ? 'kind-tag kind-next' : 'kind-tag kind-mine'} data-testid="nm-next-review">
            {ok ? '2週間後に復習' : '明日 復習'}
          </span>
        </p>
      </CompareList>
      {/* 記録が残らない知らせは、スクロールする枠の外（隠れないように） */}
      {saveError && <p class="status-ng">記録を保存できませんでした（{saveError}）</p>}
      <div class="nm-actions">
        <button type="button" class="btn btn-primary" data-testid="nm-next" onClick={onNext}>
          {nextLabel}
        </button>
      </div>
    </>
  );
}

/**
 * 手の比べ：正解と惜しい手（と、どちらでもない自分の手）。行を押すと盤がその手順になる。
 * 入りきらないときは、一覧の枠（下の札まで）の中だけがスクロールする。［次の問題へ］は動かない
 */
function CompareList({
  problem,
  myMove,
  text,
  view,
  onView,
  children,
}: {
  problem: Problem;
  myMove?: string;
  text: (usi: string) => string;
  view: View;
  onView: (view: View) => void;
  /** 一覧の下に続けて出すもの（札） */
  children: ComponentChildren;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const gap = gapOf(problem);

  // 選んでいる行が一覧の外にあるときは、見える所まで一覧の中を動かす（ページは動かさない）
  useLayoutEffect(() => {
    const list = listRef.current;
    const row = list?.querySelector('[aria-pressed="true"]');
    if (!list || !row) return;
    const l = list.getBoundingClientRect();
    const r = row.getBoundingClientRect();
    if (r.bottom > l.bottom) list.scrollTop += r.bottom - l.bottom;
    else if (r.top < l.top) list.scrollTop -= l.top - r.top;
  }, [view]);

  return (
    <div class="nm-compare" ref={listRef} data-testid="nm-compare">
      <ul>
        {compareOf(problem, myMove).map((row) => (
          <li key={row.move}>
            <CompareItem row={row} moveLabel={text(row.move)} alt={row.kind === 'mine' && !!problem.alt?.includes(row.move)} gap={row.kind === 'answer' ? gap : null} view={view} onView={onView} />
          </li>
        ))}
      </ul>
      {children}
    </div>
  );
}

/** 手の比べの 1 行：手｜札｜（正解の行だけ差）評価値。手順のある行は押せる */
function CompareItem({ row, moveLabel, alt, gap, view, onView }: { row: CompareRow; moveLabel: string; alt: boolean; gap: number | null; view: View; onView: (view: View) => void }) {
  const body = (
    <>
      <strong class="nm-cmp-move" data-testid={row.kind === 'answer' ? 'nm-answer' : undefined}>
        {moveLabel}
      </strong>
      <span class="nm-cmp-tags">
        {row.kind === 'answer' && <span class="chip chip-main">正解</span>}
        {alt && <span class="kind-tag">別解</span>}
        {row.mine && <span class="kind-tag">あなた</span>}
      </span>
      <span class="nm-cmp-value">
        {gap !== null && <span class="muted nm-cmp-gap">2番目より {gap} 良い</span>}
        {row.eval === undefined ? <span class="muted nm-cmp-none">未調査</span> : <span>{evalLabel(row.eval)}</span>}
      </span>
    </>
  );
  const attrs = { 'data-testid': 'nm-row', 'data-kind': row.kind, 'data-mine': row.mine ? '1' : undefined };
  const line = row.line;
  if (line === undefined) {
    return (
      <div class="nm-cmp-row" {...attrs}>
        {body}
      </div>
    );
  }
  return (
    <button type="button" class="nm-cmp-row" {...attrs} aria-pressed={view === line} onClick={() => onView(line)}>
      {body}
    </button>
  );
}
