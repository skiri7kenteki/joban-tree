// 次の一手のタブ（#/next-move）と成績の画面（#/next-move/stats）。v0.62.0、持ち主と決めたこと 2026-12-03。
// - タブ（v0.69.1）：調子（最近 20 問の正答率と差・◯× の帯）、主なボタン（問題を解く→復習する→先に復習する）と［復習］［履歴］、正答率の移り変わり、成績へ
// - 成績：解いた数と進み具合の棒、正答率、20 問ごとの移り変わり、種類別・戦型別・難易度別の正答率、外した問題
// 計算は src/next-move/records.ts、問題と記録の読み込みは ./nextMove.ts

import { useEffect, useState } from 'preact/hooks';
import { percent, stateOf, statsOf, type NextMoveStats, type RateRow, type TrendPoint } from '../next-move/records';
import { ensureNextMove, ensureProblems, nextMoveRecords, problemSet, setHidden } from './nextMove';
import { gameDate } from './GamesScreen';
import { Condition, ProgressBar, TrendChart } from './NextMoveCharts';
import { backTo, go } from './router';

/** 問題と記録を読む（読み終えるまでは null） */
export function useNextMoveData() {
  const [error, setError] = useState('');
  useEffect(() => {
    const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
    ensureProblems().catch(fail);
    ensureNextMove().catch(fail);
  }, []);
  const set = problemSet.value;
  const records = nextMoveRecords.value;
  return { error, set, records };
}

export function NextMoveScreen() {
  const { error, set, records } = useNextMoveData();
  useRecountOnReturn();
  if (error) return <p class="status-ng">{error}</p>;
  if (!set || !records) return <p class="muted">読み込み中…</p>;
  const stats = statsOf(set.problems, records);

  return (
    <>
      <div class="screen-header list-header">
        <h1 class="page-title">次の一手</h1>
        {set.sample && (
          <span class="muted nm-sample" data-testid="nm-sample">
            見本の問題です
          </span>
        )}
        <span class="spacer" />
      </div>

      <Condition stats={stats} />
      <Buttons stats={stats} />

      {stats.solved > 0 && <TrendSection points={stats.trend} />}
      <button type="button" class="text-link" data-testid="nm-stats-link" onClick={() => go('/next-move/stats')}>
        成績をくわしく見る ›
      </button>
      {set.skipped > 0 && <p class="muted">形のおかしい問題が {set.skipped}問 あったので、出していません。</p>}
    </>
  );
}

/** 日をまたいで画面に戻ったとき（アプリを開いたままのスマホ）に、今日の復習を数え直す */
function useRecountOnReturn() {
  const [, setNow] = useState(0);
  useEffect(() => {
    const recount = () => setNow(Date.now());
    document.addEventListener('visibilitychange', recount);
    return () => document.removeEventListener('visibilitychange', recount);
  }, []);
}

/**
 * タブのボタン。主なボタンは、まだの問題があれば［問題を解く］、無ければ［復習する］、今日の復習も無ければ［先に復習する］。
 * その下に［復習 n］と「解いた履歴」のリンク（主なボタンが復習のときはリンクだけ。1 問も解いていなければ主なボタンだけ）
 */
function Buttons({ stats }: { stats: NextMoveStats }) {
  const { unsolvedCount, reviewCount, laterCount, nextDue, solved } = stats;
  const main =
    unsolvedCount > 0
      ? { label: `問題を解く（まだ ${unsolvedCount}問）`, path: '/next-move/play' }
      : reviewCount > 0
        ? { label: `復習する（${reviewCount}問）`, path: '/next-move/review' }
        : laterCount > 0
          ? { label: '先に復習する', path: '/next-move/ahead' }
          : null;
  return (
    <div class="btn-row nm-buttons">
      <button type="button" class="btn btn-primary btn-wide" data-testid="nm-start" disabled={!main} onClick={() => main && go(main.path)}>
        {main ? main.label : '出せる問題がありません'}
      </button>
      {main?.path === '/next-move/ahead' && nextDue !== null && (
        <p class="muted num nm-next-due" data-testid="nm-next-due">
          次の予定は {gameDate(nextDue)}
        </p>
      )}
      {solved > 0 && unsolvedCount > 0 && (
        <button type="button" class="btn btn-wide" data-testid="nm-review" disabled={reviewCount === 0} onClick={() => go('/next-move/review')}>
          復習 {reviewCount}
        </button>
      )}
      {/* 見に行くだけの操作は文字のリンク（デザインの見直し 2） */}
      {solved > 0 && (
        <button type="button" class="text-link" data-testid="nm-history" onClick={() => go('/next-move/history')}>
          解いた履歴 ›
        </button>
      )}
    </div>
  );
}

export function NextMoveStatsScreen() {
  const { error, set, records } = useNextMoveData();
  const [busy, setBusy] = useState(false);
  const header = (
    <div class="screen-header list-header settings-sub-header">
      <button type="button" class="btn btn-ghost btn-back btn-back-labeled" aria-label="‹ 次の一手" data-testid="nm-stats-back" onClick={() => backTo('/next-move')}>
        ‹<span class="back-text"> 次の一手</span>
      </button>
      <h1>成績</h1>
    </div>
  );
  if (error) return <p class="status-ng">{error}</p>;
  if (!set || !records) return <p class="muted">読み込み中…</p>;
  const stats = statsOf(set.problems, records);
  const hidden = stateOf(set.problems, records).hidden;

  async function showAll() {
    setBusy(true);
    try {
      for (const p of hidden) await setHidden(p.id, false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {header}
      <div data-testid="nm-stats-summary">
        <div class="practice-section">
          <h2>解いた数</h2>
        </div>
        <p class="nm-big num" data-testid="nm-stats-solved">
          {stats.solved}
          <small>／{stats.total}問</small>
        </p>
        <ProgressBar done={stats.solved} total={stats.total} />
        <div class="practice-section">
          <h2>正答率</h2>
          <span class="muted">初めての答え</span>
        </div>
        <p class="nm-big num" data-testid="nm-stats-rate">
          {stats.rate === null ? '−' : stats.rate}
          <small>%</small>
        </p>
      </div>

      <TrendSection points={stats.trend} />

      <RateCard title="種類別" rows={stats.byKind} testId="nm-by-kind" />
      <RateCard title="戦型別" rows={stats.byOpening} testId="nm-by-opening" />
      {/* 難易度のある問題が 1 問も無いうちは、見出しごと出さない */}
      {set.problems.some((p) => p.level) && <RateCard title="難易度別" rows={stats.byLevel} testId="nm-by-level" />}

      {hidden.length > 0 && (
        <div class="card nm-hidden" data-testid="nm-hidden">
          <p>
            外した問題 <span class="num">{hidden.length}</span>問（出題せず、成績にも数えません）
          </p>
          <button type="button" class="btn" data-testid="nm-hidden-restore" disabled={busy} onClick={() => void showAll()}>
            全部戻す
          </button>
        </div>
      )}
    </>
  );
}

/** 正答率の移り変わり（見出しと折れ線）。タブと成績で同じもの */
function TrendSection({ points }: { points: readonly TrendPoint[] }) {
  return (
    <>
      <div class="practice-section">
        <h2>正答率の移り変わり</h2>
        <span class="muted">20問ごと</span>
      </div>
      <TrendChart points={points} />
    </>
  );
}

/** 解いた数がこれより少ない種類は、棒を出さない（数問の正答率は大きくぶれるため。デザインの見直し 2） */
const RATE_MIN = 5;

/** 正答率のカード：名前｜棒｜「64%（14問）」。RATE_MIN 問未満は「あと n問で出ます」 */
function RateCard({ title, rows, testId }: { title: string; rows: RateRow[]; testId: string }) {
  return (
    <>
      <div class="practice-section">
        <h2>{title}</h2>
      </div>
      <div class="card nm-rates" data-testid={testId}>
        {rows.length === 0 ? (
          <p class="muted">まだありません。</p>
        ) : (
          rows.map((r) => {
            const pct = percent(r.ok, r.total);
            return (
              <div key={r.name} class="nm-rate-row" data-testid="nm-rate-row">
                <span class="nm-rate-name">{r.name}</span>
                {r.total < RATE_MIN ? (
                  <span class="muted num nm-rate-wait">あと {RATE_MIN - r.total}問で出ます</span>
                ) : (
                  <>
                    <span class="nm-rate-bar" aria-hidden="true">
                      <span class="nm-rate-fill" style={{ width: `${pct}%` }} />
                    </span>
                    <span class="nm-rate-num num">
                      {pct}%<small>（{r.total}問）</small>
                    </span>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
