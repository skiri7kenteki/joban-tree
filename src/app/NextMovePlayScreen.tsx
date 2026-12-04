// 次の一手を解く画面（#/next-move/play〔まだ解いていない問題から無作為に続けて〕・#/next-move/retry〔解き直しを古い順に続けて〕・
// #/next-move/problem/<問題の id>〔解いた履歴から、その 1 問だけ。v0.64.0〕）。v0.62.0〜。
// 持ち主と決めたこと 2026-12-03：
// - 解く前は種類・戦型・難易度を出さない。ヒントは無い。経過時間は小さく出すだけ（制限なし）
// - 盤で 1 手指して答える。正解（answer か alt）・惜しい手（miss のどれか。まちがい）・ほかの手（まちがい）。操作バーの真ん中の［答えを見る］もまちがい
// - 答えの画面（正解のときも同じ。すぐ次へは進まない）：本線か咎め方を ‹ › でたどる。正解の手と評価値・自分の手・札（種類・戦型・難易度）。解説の文章は出さない
// - 盤は手番の側が手前（後手番の問題は後手が手前。答えの画面で手順をたどっても向きは変えない。持ち主の判断 2026-12-04）
// - 1 回答えるごとに記録（src/app/nextMove.ts）。答えの画面の［この問題を外す］で出題しない（元に戻せる）
// - 盤の画面の決まり（DESIGN.md「画面の決まり」の 3）：1 画面に収める。盤の大きさは稽古と同じ決め方（カードまでが見える大きさ）

import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { Board } from '../components/Board';
import { MoveBar } from '../components/MoveBar';
import { PromotionBox, useMoveInput } from '../components/useMoveInput';
import { evalLabel, judgeMove, lineOf, missOf, type Line, type Problem, type Verdict } from '../next-move/problems';
import { hiddenIds, pickRetry, pickUnsolved, stateOf, timeText } from '../next-move/records';
import { moveText, sideToMove } from '../shogi/position';
import { boardFitProps, bottomInFrame, measureFitFrame, useBoardFit } from './boardFit';
import { ensureNextMove, ensureProblems, nextMoveRecords, problemSet, saveAttempt, setHidden } from './nextMove';
import { backTo, go } from './router';

/** play＝まだ解いていない問題を続けて、retry＝解き直しを続けて、one＝解いた履歴から選んだ 1 問 */
export type NextMoveMode = 'play' | 'retry' | 'one';

export function NextMovePlayScreen({ mode, problemId }: { mode: NextMoveMode; problemId?: string }) {
  const set = problemSet.value;
  const records = nextMoveRecords.value;
  const [error, setError] = useState('');
  /** 今続けて解いている間に出した問題（解き直しでまたまちがえても、続けては出さない） */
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
    const p = mode === 'retry' ? pickRetry(state, seen.current) : pickUnsolved(state, seen.current);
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
  if (current === null) return mode === 'one' ? <Missing /> : <Finished mode={mode} />;
  return (
    <ProblemView
      key={`${count}:${current.id}`}
      problem={current}
      mode={mode}
      count={count}
      rest={mode === 'retry' ? stateOf(set.problems, records).retry.filter((p) => !seen.current.has(p.id)).length : null}
      onNext={() => {
        if (mode === 'one') {
          backToHistory();
          return;
        }
        setCurrent(pickNext());
        setCount(count + 1);
      }}
    />
  );
}

const backToHistory = () => backTo('/next-move/history');

/** 見出し：‹、小さい文字で画面の種類、大きい明朝で名前。‹ の戻り先は次の一手のタブ（履歴から解くときは解いた履歴） */
function Header({ kicker, label, right, fromHistory }: { kicker: string; label: string; right?: ComponentChildren; fromHistory?: boolean }) {
  return (
    <div class="screen-header">
      {/* 「次の一手」は 4 文字で戻るボタンの幅に入らないので、iPad 横でも「‹」だけ（読み上げの名前には残す） */}
      <button
        type="button"
        class="btn btn-ghost btn-back"
        aria-label={fromHistory ? '‹ 解いた履歴' : '‹ 次の一手'}
        data-testid="nm-back"
        onClick={fromHistory ? backToHistory : () => backTo('/next-move')}
      >
        ‹
      </button>
      <h1 class="tree-title book-title" data-testid="nm-title">
        <span class="book-kicker">{kicker}</span>
        <span class="book-label">{label}</span>
      </h1>
      {right}
    </div>
  );
}

/** 出す問題が無いとき */
function Finished({ mode }: { mode: NextMoveMode }) {
  return (
    <>
      <Header kicker="次の一手" label={mode === 'retry' ? '解き直し' : '問題'} />
      <div class="card nm-finished" data-testid="nm-finished">
        <p>{mode === 'retry' ? '解き直す問題はありません。' : '全部の問題を解きました。'}</p>
        <button type="button" class="btn btn-primary btn-wide" data-testid="nm-finished-stats" onClick={() => go('/next-move/stats')}>
          成績を見る
        </button>
      </div>
    </>
  );
}

/** 履歴から開いた問題が無いとき（問題集に無い・外してある） */
function Missing() {
  return (
    <>
      <Header kicker="次の一手" label="履歴から" fromHistory />
      <div class="card nm-finished" data-testid="nm-missing">
        <p>この問題はありません。</p>
        <button type="button" class="btn btn-primary btn-wide" data-testid="nm-missing-back" onClick={backToHistory}>
          履歴に戻る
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

function ProblemView({ problem, mode, count, rest, onNext }: { problem: Problem; mode: NextMoveMode; count: number; rest: number | null; onNext: () => void }) {
  const [startAt] = useState(() => Date.now());
  const [answered, setAnswered] = useState<Answered | null>(null);
  const [saveError, setSaveError] = useState('');
  /** 答えの画面でたどっている手順（惜しい手なら初めは咎め方） */
  const [showing, setShowing] = useState<'main' | 'miss'>('main');
  const [step, setStep] = useState(0);
  const [flash, setFlash] = useState(false);
  const elapsed = useElapsed(startAt, answered !== null);

  const mainLine = lineOf(problem.sfen, problem.pv, problem.last);
  /** 指した手が惜しい手なら、その咎め方 */
  const missed = missOf(problem, answered?.move);
  const missLine = missed ? lineOf(problem.sfen, missed.pv, problem.last) : null;
  const line: Line = showing === 'miss' && missLine ? missLine : mainLine;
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
      setShowing('miss');
      setStep(1);
    } else if (verdict === 'correct') {
      setShowing('main');
      setStep(1);
      setFlash(true);
    } else {
      // ほかの手・答えを見た：盤は問題の局面に戻し、正解の手順を ‹ › でたどる
      setShowing('main');
      setStep(0);
    }
    try {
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

  // 別解で正解したときも、盤は正解（answer）の本線をたどる（カードに「指した手（別解）」）
  const shownSfen = answered ? line.sfens[step] : problem.sfen;
  const shownLast = answered ? (step > 0 ? line.moves[step - 1] : problem.last) : problem.last;
  const total = line.moves.length;

  const jump = (n: number) => {
    setFlash(false);
    setStep(Math.max(0, Math.min(total, n)));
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
  const cardRef = useRef<HTMLElement>(null);
  // 同じ問題の間は、一度縮めた盤を戻さない（答えのカードが出ても盤が行ったり来たりしない）
  const fitMemo = useRef<number | null>(null);
  const boardFit = useBoardFit(boardRef, (board) => {
    const frame = frameRef.current;
    const width = frame && cardRef.current ? measureFitFrame(board, frame, bottomInFrame(frame, cardRef.current)) : null;
    const kept = fitMemo.current !== null && width !== null ? Math.min(fitMemo.current, width) : width;
    fitMemo.current = kept;
    return kept;
  });

  const ok = answered?.verdict === 'correct';
  const kicker = mode === 'one' ? '履歴から' : mode === 'retry' ? `解き直し ${count}問目${rest !== null ? `（あと ${rest}問）` : ''}` : `次の一手 ${count}問目`;

  return (
    <div class="board-screen">
      <Header kicker={kicker} label={mode === 'retry' ? '解き直し' : '次の一手は？'} fromHistory={mode === 'one'} right={answered && <HideButton problemId={problem.id} />} />

      <div class="study-head">
        <p class="study-title study-title-line practice-head nm-head" data-testid="nm-head">
          {!answered ? (
            <span data-testid="nm-turn">
              <strong>{turnText}</strong>　次の一手は？
            </span>
          ) : ok ? (
            <span class="nm-result ok" data-testid="nm-result" data-ok="1">
              ◯ 正解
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
                {showing === 'miss' ? '咎め方' : '正解'} {step}／{total}手
              </span>
            </MoveBar>
          ) : (
            // 解いている間の操作バー：真ん中に［答えを見る（まちがいにします）］だけ（‹ › は答えの後）
            <div class="move-bar" data-testid="nm-nav">
              <div class="move-bar-inner">
                <button
                  type="button"
                  class="move-bar-center move-bar-action nm-giveup"
                  data-testid="nm-giveup"
                  onClick={() => {
                    input.clear();
                    void answer('gaveup');
                  }}
                >
                  答えを見る（まちがいにします）
                </button>
              </div>
            </div>
          )}
        </div>

        <div class="tree-side board-frame" ref={frameRef}>
          <section class="card review-prompt nm-card" ref={cardRef} data-testid="nm-card" data-phase={answered ? 'answer' : 'ask'}>
            {!answered ? (
              <p class="muted">盤の駒をタップ → 行き先をタップで答えます。</p>
            ) : (
              <AnswerCard
                problem={problem}
                answered={answered}
                text={text}
                showingMiss={showing === 'miss'}
                onShowMain={() => {
                  setShowing('main');
                  setStep(0);
                }}
                saveError={saveError}
                nextLabel={mode === 'one' ? '履歴に戻る' : '次の問題へ'}
                onNext={onNext}
              />
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

/** 答えのカード：正解の手と評価値・自分の手・札・ボタン（解説の文章は出さない） */
function AnswerCard({
  problem,
  answered,
  text,
  showingMiss,
  onShowMain,
  saveError,
  nextLabel,
  onNext,
}: {
  problem: Problem;
  answered: Answered;
  text: (usi: string) => string;
  showingMiss: boolean;
  onShowMain: () => void;
  saveError: string;
  /** 主なボタンの文字（続けて解くときは次の問題へ、履歴からは履歴に戻る） */
  nextLabel: string;
  onNext: () => void;
}) {
  const ok = answered.verdict === 'correct';
  const mine = answered.move && answered.move !== problem.answer ? answered.move : null;
  const missed = missOf(problem, answered.move);

  return (
    <>
      <p class="nm-moves num">
        <span>
          正解 <strong data-testid="nm-answer">{text(problem.answer)}</strong> <span class="muted">{evalLabel(problem.answerEval)}</span>
        </span>
        {mine && (
          <span data-testid="nm-mine">
            {ok ? '指した手' : 'あなた'} <strong>{text(mine)}</strong>
            {missed && <span class="muted"> {evalLabel(missed.eval)}</span>}
            {ok && <span class="muted">（別解）</span>}
          </span>
        )}
      </p>
      <p class="nm-tags">
        <span class="kind-tag" data-testid="nm-kind">
          {problem.kind}
        </span>
        <span class="kind-tag" data-testid="nm-opening">
          {problem.opening}
        </span>
        {problem.level && <span class="kind-tag">{problem.level}</span>}
        {!ok && (
          <span class="kind-tag kind-mine" data-testid="nm-to-retry">
            解き直しに入れました
          </span>
        )}
      </p>
      {saveError && <p class="status-ng">記録を保存できませんでした（{saveError}）</p>}
      <div class="nm-actions">
        {showingMiss && (
          <button type="button" class="btn" data-testid="nm-show-main" onClick={onShowMain}>
            正解の手順を見る
          </button>
        )}
        <button type="button" class="btn btn-primary" data-testid="nm-next" onClick={onNext}>
          {nextLabel}
        </button>
      </div>
    </>
  );
}

/** 見出しの右の［この問題を外す］（答えの後だけ。外すと出題しない・成績に数えない。もう一度押すと戻す） */
function HideButton({ problemId }: { problemId: string }) {
  const hidden = hiddenIds(nextMoveRecords.value ?? []).has(problemId);
  const [busy, setBusy] = useState(false);
  async function toggle() {
    setBusy(true);
    try {
      await setHidden(problemId, !hidden);
    } finally {
      setBusy(false);
    }
  }
  return (
    <button type="button" class={hidden ? 'btn nm-hide on' : 'btn nm-hide'} data-testid="nm-hide" aria-pressed={hidden} disabled={busy} onClick={() => void toggle()}>
      {hidden ? '外しました（戻す）' : 'この問題を外す'}
    </button>
  );
}
