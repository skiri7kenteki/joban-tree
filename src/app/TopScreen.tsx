// ホーム（# なし・#/home。v0.81.0、持ち主の依頼と判断 2026-12-08。Muse の絵をもとにした見本「見本4」と iPad 横の「案B」）。
// アプリを開くといつもここ。今日やることの入口：
//   - 上にロゴ（Muse の絵。src/assets/home-logo.webp）
//   - 次の一手：正答率・今日解いた数・最近 8 問の ●×・［復習 n問 ›］・主なボタン［問題を解く ›］
//   - 今日の稽古：本数と理由ごとの数・［始める ›］（iPad 横は今日の研究手順の名前と理由の札も）
//   - 身についた研究：身についた／稽古できる本数と緑の棒・「あと n本」
//   - 定跡帳：定跡帳の数と研究の本数・食い違いがあれば朱の札。押すと定跡帳のタブ
//   - 続きから：最後に開いた定跡帳の局面（src/app/lastBook.ts）を小さな盤で。押すとその局面
// 数え方はそれぞれのタブと同じ（次の一手＝statsOf、稽古＝planNow・summarizePractice、食い違い＝findConflicts）

import { useEffect, useMemo } from 'preact/hooks';
import logoUrl from '../assets/home-logo.webp';
import { Board } from '../components/Board';
import { ResultMark } from '../components/ResultMark';
import { statsOf, RESULT_PAGE, type NextMoveStats } from '../next-move/records';
import { REASON_TEXT, summarizePractice, type PracticeReason } from '../practice/practice';
import { STARTPOS_SFEN, applyUsiMove } from '../shogi/position';
import { groupStudies, splitBookLabel } from '../tree/organize';
import { bookIndexes, findConflicts } from '../tree/positions';
import type { Study } from '../tree/types';
import { BackupNudge } from './DataSection';
import { SyncNudge } from './DriveSection';
import { lastBook } from './lastBook';
import { useNextMoveData } from './NextMoveScreen';
import { ensurePositions, positionNotes } from './positions';
import { bookPath, go } from './router';
import { autoPutSample } from './SampleStudies';
import { ensureStudies, library } from './studies';
import { useStudyDue } from './StudyList';
import { allTemplates, myTemplates, refreshMyTemplates } from './TemplateDialogs';

export function TopScreen({ isolationMessage }: { isolationMessage: string | null }) {
  void myTemplates.value;
  const studies = library.value;
  useEffect(() => {
    // 研究手順が 1 本も無い端末には、ホームを開いた時点でサンプルを入れる（持ち主の依頼 2026-12-13。「0本」と出さないため）
    ensureStudies()
      .then((list) => autoPutSample(list))
      .catch(() => undefined);
    if (!myTemplates.value) void refreshMyTemplates().catch(() => undefined);
  }, []);
  return (
    <div class="top" data-testid="top-screen">
      <h1 class="top-logo">
        <img src={logoUrl} alt="将棋ラボ" width={1200} height={491} />
      </h1>
      {isolationMessage && <p class="notice notice-danger">{isolationMessage}</p>}
      <div class="top-cards">
        <NextMoveCard />
        <PracticeCards studies={studies ?? []} ready={studies !== null} />
        {studies && <ContinueCard studies={studies} />}
      </div>
      {/* バックアップ・同期の知らせは、カードの位置を動かさないように下に */}
      <div class="top-nudges">
        {studies && <SyncNudge />}
        {studies && <BackupNudge studies={studies} />}
      </div>
    </div>
  );
}

/** カードの見出しの行（明朝の名前と、右に見に行くだけの文字のリンク） */
function CardHead({ title, link }: { title: string; link?: { text: string; testId: string; onClick: () => void } }) {
  return (
    <div class="top-card-head">
      <h2 class="top-card-title">{title}</h2>
      {link && (
        <button type="button" class="text-link" data-testid={link.testId} onClick={link.onClick}>
          {link.text}
        </button>
      )}
    </div>
  );
}

/** 次の一手：正答率・今日解いた数・最近 8 問・［復習 n問 ›］・［問題を解く ›］ */
function NextMoveCard() {
  const { error, set, records } = useNextMoveData();
  const stats: NextMoveStats | null = set && records ? statsOf(set.problems, records) : null;
  const solved = stats !== null && stats.solved > 0;
  const recent = stats ? stats.results.slice(-RESULT_PAGE) : [];
  const left = stats ? stats.unsolvedCount > 0 : true;
  return (
    <section class="card top-card top-nm" data-testid="top-nm">
      <CardHead title="次の一手" link={solved ? { text: '成績 ›', testId: 'top-nm-stats', onClick: () => go('/next-move/stats') } : undefined} />
      {error && <p class="status-ng">{error}</p>}
      <div class="top-nm-numbers">
        <p class="top-big num" data-testid="top-nm-rate">
          {solved && stats.rate !== null ? stats.rate : '–'}
          <small>%</small>
        </p>
        <p class="top-nm-note">
          <span class="muted">正答率</span>
          <span class="num" data-testid="top-nm-today">
            今日 {stats ? stats.todayCount : 0}問
          </span>
        </p>
        <span class="spacer" />
        {stats && stats.reviewCount > 0 && (
          <button type="button" class="nm-pill num" data-testid="top-nm-review" onClick={() => go('/next-move/review')}>
            復習 {stats.reviewCount}問 ›
          </button>
        )}
      </div>
      {recent.length > 0 ? (
        <div class="top-marks" data-testid="top-nm-recent" aria-label="最近の結果">
          {recent.map((ok, i) => (
            <span key={i} class="top-mark" data-ok={ok ? '1' : '0'} aria-label={ok ? '正解' : 'まちがい'}>
              <ResultMark ok={ok} />
            </span>
          ))}
        </div>
      ) : (
        <p class="muted top-marks-empty">{stats ? 'まだ解いていません' : '読み込み中…'}</p>
      )}
      {left ? (
        <button type="button" class="btn btn-primary top-start" data-testid="top-nm-start" onClick={() => go('/next-move/play')}>
          問題を解く<span aria-hidden="true">›</span>
        </button>
      ) : (
        <button type="button" class="btn top-start" data-testid="top-nm-start" onClick={() => go('/next-move')}>
          全部の問題を解きました<span aria-hidden="true">›</span>
        </button>
      )}
    </section>
  );
}

/** 今日の稽古・身についた研究・定跡帳の 3 枚 */
function PracticeCards({ studies, ready }: { studies: readonly Study[]; ready: boolean }) {
  const templates = allTemplates();
  const { records, plan } = useStudyDue(studies);
  const summary = plan && records ? summarizePractice(studies, records, plan.today.length, templates) : null;
  const today = plan?.today ?? [];
  const count = (r: PracticeReason) => today.filter((i) => i.reason === r).length;
  const groups = ready ? groupStudies(studies, templates) : [];
  const conflicts = useConflictCount(studies);
  const learnedRate = summary && summary.total > 0 ? Math.round((summary.learned / summary.total) * 100) : 0;
  return (
    <>
      <section class="card top-card top-practice" data-testid="top-practice">
        <CardHead title="今日の稽古" />
        <p class="top-big num" data-testid="top-practice-count">
          {summary ? summary.today : '–'}
          <small>本</small>
        </p>
        <p class="top-reasons num">
          {count('game') > 0 && <span class="top-reason-danger">実戦で違う手 {count('game')}</span>}
          {count('wrong') > 0 && <span class="top-reason-danger">前回まちがい {count('wrong')}</span>}
          {(count('due') > 0 || count('new') > 0) && (
            <span>
              {[count('due') > 0 ? `日が来た ${count('due')}` : '', count('new') > 0 ? `はじめて ${count('new')}` : ''].filter(Boolean).join('・')}
            </span>
          )}
          {summary && summary.today === 0 && <span class="muted">{summary.total === 0 ? '研究手順を登録すると始められます' : '今日の分は終わりました'}</span>}
        </p>
        {/* iPad 横だけ：今日の研究手順の名前と理由の札（スマホ縦は CSS で隠す） */}
        {today.length > 0 && (
          <ul class="top-practice-list" data-testid="top-practice-list">
            {today.slice(0, 6).map((i) => (
              <li key={i.study.id}>
                <span class="top-practice-name">{i.study.name}</span>
                <span class={i.reason === 'game' || i.reason === 'wrong' ? 'tag top-tag top-tag-danger' : 'tag top-tag'}>{REASON_TEXT[i.reason]}</span>
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          class="text-link top-go"
          data-testid="top-practice-start"
          onClick={() => go(summary && summary.today > 0 ? '/practice/play' : '/practice')}
        >
          {summary && summary.today > 0 ? '始める ›' : '稽古のタブ ›'}
        </button>
      </section>
      <section class="card top-card top-learned" data-testid="top-learned">
        <CardHead title="身についた研究" />
        <p class="top-mid num" data-testid="top-learned-count">
          {summary ? summary.learned : '–'}
          <small>／{summary ? summary.total : '–'}本</small>
        </p>
        <div class="nm-progress-bar top-learned-bar" role="img" aria-label={`身についた ${learnedRate}%`}>
          <span style={{ width: `${learnedRate}%` }} />
        </div>
        {summary && summary.total > summary.learned && <span class="muted num top-learned-left">あと {summary.total - summary.learned}本</span>}
      </section>
      <button type="button" class="card top-card top-books" data-testid="top-books" onClick={() => go('/')}>
        <CardHead title="定跡帳" />
        <span class="top-books-text num">
          {groups.length}冊・研究 {studies.length}本
        </span>
        {conflicts > 0 && (
          <span class="tag top-tag top-tag-danger" data-testid="top-conflicts">
            食い違い {conflicts}か所
          </span>
        )}
      </button>
    </>
  );
}

/** 食い違いの数（定跡帳のタブの知らせと同じ数え方） */
function useConflictCount(studies: readonly Study[]): number {
  void positionNotes.value;
  useEffect(() => {
    void ensurePositions().catch(() => undefined);
  }, []);
  const indexes = useMemo(() => bookIndexes(studies), [studies]);
  return useMemo(
    () => (positionNotes.value && studies.length > 1 ? findConflicts(indexes, positionNotes.value).filter((c) => !c.ok).length : 0),
    [indexes, positionNotes.value],
  );
}

/** 続きから：最後に開いた定跡帳の局面（研究手順が消えていれば出さない） */
function ContinueCard({ studies }: { studies: readonly Study[] }) {
  const last = lastBook.value;
  const study = last ? studies.find((s) => s.id === last.study) : undefined;
  if (!last || !study) return null;
  const ply = Math.min(last.ply, study.moves.length);
  let sfen = STARTPOS_SFEN;
  for (const m of study.moves.slice(0, ply)) sfen = applyUsiMove(sfen, m)?.sfen ?? sfen;
  const lastMove = ply > 0 ? study.moves[ply - 1] : undefined;
  const group = groupStudies(studies, allTemplates()).find((g) => g.key === last.key);
  const name = group ? splitBookLabel(group.label).name : study.name;
  const open = () => go(bookPath(last.key, study.id, ply));
  return (
    <section class="card top-card top-continue" data-testid="top-continue">
      <CardHead title="続きから" link={{ text: '開く ›', testId: 'top-continue-open', onClick: open }} />
      <button type="button" class="top-continue-body" onClick={open} aria-label={`${name} の ${ply}手目を開く`}>
        <div class="mini-board top-board">
          <Board sfen={sfen} lastMove={lastMove} />
        </div>
        <span class="top-continue-text">
          <span class="top-continue-name" data-testid="top-continue-name">
            {name}
          </span>
          <span class="muted num">
            {ply}手目まで・{study.name}
          </span>
        </span>
      </button>
    </section>
  );
}
