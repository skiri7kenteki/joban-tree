// 次の一手のタブ（#/next-move）と成績の画面（#/next-move/stats）。v0.62.0、持ち主と決めたこと 2026-12-03。
// - タブ（v0.72.0。持ち主の画像をもとに組み直した 2026-12-05）：見出しの右に「履歴 ›」、次の問題のカード（駒の絵と主なボタン）、
//   数字のカード（全体の正答率・今日解いた数）、最近の結果のカード（8 問ずつめくれる ●×・成績へ）、復習のカード。
//   v0.73.0：次の問題は新しい問題だけ、復習はいつも復習のカードから（持ち主の判断 2026-12-06）
//   v0.75.0：復習の下に「問題を探す」のカード（→ #/next-move/search。いつも出す。持ち主の判断 2026-12-06）
// - 成績：解いた数と進み具合の棒、正答率、20 問ごとの移り変わり、種類別・戦型別・難易度別の正答率、外した問題
// 計算は src/next-move/records.ts、問題と記録の読み込みは ./nextMove.ts

import { useEffect, useState } from 'preact/hooks';
import { percent, stateOf, statsOf, type NextMoveStats, type RateRow, type TrendPoint } from '../next-move/records';
import { ensureNextMove, ensureProblems, nextMoveRecords, problemSet, setHidden } from './nextMove';
import { gameDate } from './GamesScreen';
import { ProgressBar, QuestionPiece, RecentResults, TrendChart } from './NextMoveCharts';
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
        {/* 見に行くだけの操作は文字のリンク。1 問も解いていなければ出さない */}
        {stats.answered > 0 && (
          <button type="button" class="text-link" data-testid="nm-history" onClick={() => go('/next-move/history')}>
            履歴 ›
          </button>
        )}
      </div>

      <NextCard stats={stats} />
      {stats.answered === 0 ? (
        <p class="muted" data-testid="nm-summary">
          まだ解いていません
        </p>
      ) : (
        <>
          {/* 問題を探すから解いた答えは正答率に入れないので、［問題を解く］で 1 問も解いていなければ数字と最近の結果は出さない */}
          {stats.solved > 0 && (
            <>
              <NumbersCard stats={stats} />
              <section class="card nm-tab-card nm-results" data-testid="nm-results">
                <div class="nm-card-head">
                  <h2 class="nm-card-title">最近の結果</h2>
                  <button type="button" class="text-link" data-testid="nm-stats-link" onClick={() => go('/next-move/stats')}>
                    成績 ›
                  </button>
                </div>
                <RecentResults results={stats.results} from={stats.resultsFrom} />
              </section>
            </>
          )}
          <ReviewCard stats={stats} />
        </>
      )}
      <SearchCard total={stats.total} />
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
 * 次の問題のカード：左に駒の絵、右に「次の問題」・主なボタン［問題を解く ›］。
 * まだ解いていない問題だけを出す。全部解いたら押せない（復習は下の復習のカードから。持ち主の判断 2026-12-06）
 */
function NextCard({ stats }: { stats: NextMoveStats }) {
  const left = stats.unsolvedCount > 0;
  return (
    <section class="card nm-tab-card nm-next" data-testid="nm-next-card">
      <QuestionPiece />
      <div class="nm-next-body">
        {/* 補助の文字は全部解いたときだけ（ふだんの説明文は要らない。持ち主の判断 2026-12-06） */}
        {!left && (
          <p class="muted nm-next-note" data-testid="nm-unsolved">
            全部の問題を解きました
          </p>
        )}
        <h2 class="nm-next-title">次の問題</h2>
        <button type="button" class="btn btn-primary nm-start" data-testid="nm-start" disabled={!left} onClick={() => go('/next-move/play')}>
          問題を解く<span aria-hidden="true">›</span>
        </button>
      </div>
    </section>
  );
}

/** 数字のカード：左に全体の正答率（初めての答え）と棒、右に今日解いた数（集計の数字。持ち主の判断 2026-12-05） */
function NumbersCard({ stats }: { stats: NextMoveStats }) {
  return (
    <section class="card nm-tab-card nm-numbers" data-testid="nm-summary">
      <div class="nm-number">
        <p class="muted nm-number-label">全体の正答率</p>
        <p class="nm-big num" data-testid="nm-summary-rate">
          {stats.rate}
          <small>%</small>
        </p>
        <p class="muted num nm-number-note" data-testid="nm-summary-count">
          {stats.ok}／{stats.solved}問 正解
        </p>
        <div class="nm-progress-bar nm-rate-bar" role="img" aria-label={`正答率 ${stats.rate}%`}>
          <span class="nm-rate-fill" style={{ width: `${stats.rate ?? 0}%` }} />
        </div>
      </div>
      <div class="nm-number">
        <p class="muted nm-number-label">今日 解いた数</p>
        <p class="nm-big num" data-testid="nm-today">
          {stats.todayCount}
          <small>問</small>
        </p>
      </div>
    </section>
  );
}

/**
 * 復習のカード（1 問でも解いたらいつも出す）：時計の絵・「復習」・「前回：12/05」、右に［n問 ›］（→ 今日の復習）。
 * 今日の復習が 0 で先の予定があれば［先に復習 ›］（→ 先に復習）。どちらも無ければ［0問 ›］を押せない形
 */
function ReviewCard({ stats }: { stats: NextMoveStats }) {
  const { reviewCount, laterCount, lastReviewAt } = stats;
  const ahead = reviewCount === 0 && laterCount > 0;
  return (
    <section class="card nm-tab-card nm-review-card">
      <svg class="nm-clock" viewBox="0 0 34 34" aria-hidden="true">
        <circle cx="17" cy="17" r="14" />
        <path d="M17 9v8l6 3" />
      </svg>
      <div class="nm-review-body">
        <h2 class="nm-card-title">復習</h2>
        <p class="muted num nm-number-note" data-testid="nm-review-last">
          前回：{lastReviewAt === null ? 'まだ' : gameDate(lastReviewAt)}
        </p>
      </div>
      <button
        type="button"
        class="nm-pill num"
        data-testid="nm-review"
        disabled={reviewCount === 0 && !ahead}
        onClick={() => go(ahead ? '/next-move/ahead' : '/next-move/review')}
      >
        {ahead ? '先に復習 ›' : `${reviewCount}問 ›`}
      </button>
    </section>
  );
}

/** 問題を探すのカード（いつも出す）：虫眼鏡の絵・「問題を探す」・「戦型・手筋から 全200問」、右に［一覧 ›］ */
function SearchCard({ total }: { total: number }) {
  return (
    <section class="card nm-tab-card nm-review-card" data-testid="nm-search-card">
      <svg class="nm-clock" viewBox="0 0 34 34" aria-hidden="true">
        <circle cx="14" cy="14" r="9" />
        <path d="M21 21l9 9" />
      </svg>
      <div class="nm-review-body">
        <h2 class="nm-card-title">問題を探す</h2>
        <p class="muted num nm-number-note">戦型・手筋から 全{total}問</p>
      </div>
      <button type="button" class="nm-pill nm-pill-plain" data-testid="nm-search" onClick={() => go('/next-move/search')}>
        一覧 ›
      </button>
    </section>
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

/** 正答率の移り変わり（見出しと折れ線）。成績の画面だけ（タブからは外した 2026-12-05） */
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
