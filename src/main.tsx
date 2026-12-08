// アプリ本体の入口。画面の切り替え（router.ts）に合わせて、ホーム・次の一手・定跡帳・稽古・設定（と隠している実戦）の画面を出す。
// 一覧の画面（5 つのタブ）だけ、画面の下にタブを出す。
import { render } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import './styles/base.css';
import './app/app.css';
import { TabBar } from './components/TabBar';
import { ensureCrossOriginIsolated, type IsolationState } from './isolation';
import { isInAppBrowser, openInExternalBrowserIfNeeded } from './inAppBrowser';
import { pruneOldBigFiles } from './engine/config';
import { route, tabOf } from './app/router';
import { HomeScreen } from './app/HomeScreen';
import { TopScreen } from './app/TopScreen';
import { SettingsScreen } from './app/SettingsScreen';
import { PracticeScreen } from './app/PracticeScreen';
import { PracticePlayScreen } from './app/PracticePlayScreen';
import { BookScreen } from './app/BookScreen';
import { StudyKifImportScreen } from './app/StudyKifImportScreen';
import { fixStudiesOnStart } from './app/studyFix';
import { askPersistIfData } from './storage/persist';
import { GamesScreen } from './app/GamesScreen';
import { GameScreen } from './app/GameScreen';
import { NextMoveScreen, NextMoveStatsScreen } from './app/NextMoveScreen';
import { NextMovePlayScreen } from './app/NextMovePlayScreen';
import { NextMoveHistoryScreen } from './app/NextMoveHistoryScreen';
import { NextMoveSearchScreen } from './app/NextMoveSearchScreen';
import { SyncOverlay, syncing } from './app/syncing';

function App() {
  const [isolation, setIsolation] = useState<IsolationState | 'checking'>('checking');

  useEffect(() => {
    ensureCrossOriginIsolated().then((state) => {
      setIsolation(state);
      // 古い版のエンジン・評価関数を端末から消す
      if (state === 'isolated') pruneOldBigFiles().catch(() => undefined);
    });
  }, []);

  const r = route.value;
  const tab = tabOf(r);
  return (
    <div class={tab ? 'app has-tabs' : 'app'} data-testid="isolation" data-state={isolation}>
      {/* 同期している間は、キーボードでも操作できないようにする */}
      {/* KIF の取り込みはタブが無いが、一覧の画面と同じ左右の余白にする */}
      <main class={r.name === 'study-import' ? 'main main-gutter' : 'main'} inert={syncing.value}>
        {r.name === 'top' && <TopScreen isolationMessage={isolationMessage(isolation)} />}
        {r.name === 'home' && <HomeScreen isolationMessage={isolationMessage(isolation)} />}
        {r.name === 'practice' && <PracticeScreen />}
        {r.name === 'practice-play' && (
          <PracticePlayScreen
            key={`${r.study ?? ''}/${r.group ?? ''}`}
            target={r.group !== undefined ? { kind: 'group', key: r.group } : r.study ? { kind: 'one', studyId: r.study } : { kind: 'today' }}
          />
        )}
        {r.name === 'next-move' && <NextMoveScreen />}
        {r.name === 'next-move-play' && <NextMovePlayScreen key={`${r.mode}:${r.problemId ?? ''}:${r.from ?? ''}`} mode={r.mode} problemId={r.problemId} from={r.from} />}
        {r.name === 'next-move-history' && <NextMoveHistoryScreen />}
        {r.name === 'next-move-search' && <NextMoveSearchScreen />}
        {r.name === 'next-move-stats' && <NextMoveStatsScreen />}
        {r.name === 'games' && <GamesScreen />}
        {r.name === 'game' && <GameScreen key={r.id} id={r.id} />}
        {r.name === 'book' && (
          <BookScreen key={`book:${r.key}:${r.line?.join('.') ?? ''}`} bookKey={r.key} id={r.study} ply={r.ply} template={r.template} line={r.line} />
        )}
        {r.name === 'study-import' && <StudyKifImportScreen />}
        {r.name === 'settings' && <SettingsScreen page={r.page} />}
      </main>
      {tab && <TabBar current={tab} />}
      <SyncOverlay />
    </div>
  );
}

/** エンジンが使えないときの説明（使えるなら null） */
function isolationMessage(state: IsolationState | 'checking'): string | null {
  // LINE などアプリの中のブラウザでは動かないので、いつものブラウザで開いてもらう
  if ((state === 'failed' || state === 'no-service-worker') && isInAppBrowser()) {
    return 'LINE などアプリの中のブラウザでは、エンジン（将棋 AI）が動きません。画面の ⋮ などのメニューから「ブラウザで開く」を選んで、Chrome か Safari で開いてください。';
  }
  switch (state) {
    case 'checking':
    case 'isolated':
      return null;
    case 'reloading':
      return '準備のため、ページを読み込み直しています…';
    case 'no-service-worker':
      return 'このブラウザでは、エンジン（将棋 AI）を動かす準備ができません。Safari か Chrome の新しい版で開いてください。';
    case 'failed':
      return 'エンジン（将棋 AI）を動かす準備ができませんでした。アプリを開き直してください。';
  }
}

// LINE の中で開かれたら、いつものブラウザで開き直してもらう
openInExternalBrowserIfNeeded();

// ずれてしまった研究手順（戦型の側・名前）を直す（段階10 の直し。直すものが無ければ何もしない）
fixStudiesOnStart();
// 段階17：研究手順かツリー（前の版のデータ）が 1 つでもあれば、ブラウザにデータを消さないよう頼む（守られていれば何もしない）
void askPersistIfData();

render(<App />, document.getElementById('root')!);
