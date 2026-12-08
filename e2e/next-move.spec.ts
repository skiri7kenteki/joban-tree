// 次の一手（v0.62.0。持ち主と決めたこと 2026-12-03。仕様は .claude/rules/next-move.md）
// タブ → 解く → 正解 → 次へ → まちがい（惜しい手）→ 咎め方 → 答えを見る → 翌日の復習 → 成績（図） → 外した問題を戻す。1 画面に収まる（360×640・390×844・iPad 横）
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { evalLabel, gapOf, type Problem } from '../src/next-move/problems';
import { legalMoves } from '../src/shogi/position';
import { Color, Position, Square } from 'tsshogi';

test.use({ hasTouch: true });

const PROBLEMS = (JSON.parse(readFileSync(new URL('../src/data/next-move/problems.json', import.meta.url), 'utf8')) as { problems: Problem[] }).problems;

/** USI の手のマス（7g7f → 77・76。打つ手は from が null） */
function squares(usi: string): { from: string | null; drop: string | null; to: string } {
  const sq = (s: string) => `${s[0]}${s.charCodeAt(1) - 96}`;
  return usi[1] === '*' ? { from: null, drop: usi[0], to: sq(usi.slice(2, 4)) } : { from: sq(usi.slice(0, 2)), drop: null, to: sq(usi.slice(2, 4)) };
}

const DROP_NAME: Record<string, string> = { P: '歩', L: '香', N: '桂', S: '銀', G: '金', B: '角', R: '飛' };

/** 盤で指す（成るかを聞かれたら、手の通りに答える） */
async function play(page: Page, usi: string) {
  const board = page.getByTestId('nm-board');
  const turn = (await currentProblem(page)).sfen.split(' ')[1] === 'b' ? 'black' : 'white';
  const { from, drop, to } = squares(usi);
  if (from) await board.locator(`[data-square="${from}"]`).click();
  else await board.getByTestId(`hand-${turn}`).locator('button.hand-tap', { hasText: DROP_NAME[drop!] }).click();
  await board.locator(`[data-square="${to}"]`).click();
  const promote = page.locator('.promote-box');
  if (await promote.isVisible().catch(() => false)) await promote.getByRole('button', { name: usi.endsWith('+') ? '成る' : '成らない' }).click();
}

async function currentProblem(page: Page): Promise<Problem> {
  const id = await page.getByTestId('nm-board').getAttribute('data-problem');
  return PROBLEMS.find((p) => p.id === id)!;
}

/** 手の比べの行 */
const rows = (page: Page) => page.getByTestId('nm-row');
const answerRow = (page: Page) => page.locator('[data-testid="nm-row"][data-kind="answer"]');
const missRows = (page: Page) => page.locator('[data-testid="nm-row"][data-kind="miss"]');
const myRow = (page: Page) => page.locator('[data-testid="nm-row"][data-mine="1"]');

/** 正解でも別解でも惜しい手でもない、指せる手（成りを聞かれないもの） */
function otherMove(p: Problem): string {
  const known = [p.answer, ...(p.alt ?? []), ...(p.miss ?? []).map((m) => m.move)];
  const squaresOf = (m: string) => m.slice(0, 4);
  const move = legalMoves(p.sfen).find((m) => m[1] !== '*' && !m.endsWith('+') && !known.some((k) => squaresOf(k) === squaresOf(m)));
  if (!move) throw new Error('ほかの手がありません');
  return move;
}

/** 保存場所の次の一手の記録を全部読む */
async function storedRecords(page: Page) {
  return page.evaluate(
    () =>
      new Promise<{ problemId: string; at: number; retry: boolean }[]>((resolve, reject) => {
        const r = indexedDB.open('joban-tree');
        r.onerror = () => reject(r.error);
        r.onsuccess = () => {
          const g = r.result.transaction('nextMove').objectStore('nextMove').getAll();
          g.onsuccess = () => resolve(g.result);
        };
      }),
  );
}

/** 盤の上の行に出る手番の文字 */
const turnText = (p: Problem) => (p.sfen.split(' ')[1] === 'w' ? '☖ 後手番' : '☗ 先手番');

/** 解く前：盤の上は手番だけ、「次の一手は？」は見出しの分だけ、カードに直前の手の文字は無い */
async function plainAsk(page: Page, headings = 1) {
  await expect(page.getByTestId('nm-turn')).toHaveText(turnText(await currentProblem(page)));
  expect((await page.locator('body').innerText()).split('次の一手は？').length - 1).toBe(headings);
  await expect(page.getByTestId('nm-card')).toHaveText('盤で指して答える');
}

/** 問題を外した印を保存場所に入れる（画面に外すボタンは無い。前に外した問題・同期で届いた印と同じ形）。読み直して反映する */
async function hideProblem(page: Page, problemId: string) {
  await page.evaluate(
    (id) =>
      new Promise<void>((resolve) => {
        const r = indexedDB.open('joban-tree');
        r.onsuccess = () => {
          const tx = r.result.transaction('nextMove', 'readwrite');
          tx.objectStore('nextMove').put({ id: `hide:${id}`, problemId: id, at: Date.now(), hidden: true });
          tx.oncomplete = () => resolve();
        };
      }),
    problemId,
  );
  await page.reload();
}

/** 答えの記録を days 日前のことにする（日がたった形にする）。読み直して反映する */
async function ageRecords(page: Page, days: number) {
  await page.evaluate(
    (ms) =>
      new Promise<void>((resolve) => {
        const r = indexedDB.open('joban-tree');
        r.onsuccess = () => {
          const tx = r.result.transaction('nextMove', 'readwrite');
          const store = tx.objectStore('nextMove');
          const g = store.getAll();
          g.onsuccess = () => g.result.forEach((x) => store.put({ ...x, at: x.at - ms }));
          tx.oncomplete = () => resolve();
        };
      }),
    days * 86400000,
  );
  await page.reload();
}

/** 答えの記録を入れる（daysAgo 日前に解いた形）。読み直して反映する */
async function seed(page: Page, list: { problemId: string; daysAgo: number; ok: boolean }[]) {
  await page.evaluate(
    (rows) =>
      new Promise<void>((resolve) => {
        const r = indexedDB.open('joban-tree');
        r.onsuccess = () => {
          const tx = r.result.transaction('nextMove', 'readwrite');
          rows.forEach((x, i) => tx.objectStore('nextMove').put({ id: `a-seed-${i}`, problemId: x.problemId, at: Date.now() - x.daysAgo * 86400000 + i, ok: x.ok, ms: 1000, retry: false }));
          tx.oncomplete = () => resolve();
        };
      }),
    list,
  );
  await page.reload();
}

/** 今日から days 日後の「12/08」の形（年が変われば年も） */
function dateAfter(days: number): string {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
  const md = `${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
  return d.getFullYear() === now.getFullYear() ? md : `${d.getFullYear()}/${md}`;
}

/** ページ全体がスクロールせず、盤と操作バーが画面の中 */
async function fitsOneScreen(page: Page) {
  const r = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid="nm-nav"]')!.getBoundingClientRect();
    const board = document.querySelector('[data-testid="nm-board"]')!.getBoundingClientRect();
    return { scroll: document.scrollingElement!.scrollHeight - innerHeight, bar: bar.bottom - innerHeight, board: board.top };
  });
  expect(r.scroll).toBeLessThanOrEqual(1);
  expect(r.bar).toBeLessThanOrEqual(0);
  expect(r.board).toBeGreaterThanOrEqual(0);
}

test('タブ → 解く（正解・惜しい手・答えを見る）→ 翌日の復習 → 成績 → 外した問題を戻す', async ({ page }) => {
  await page.goto('./#/next-move');
  await expect(page.locator('.tabbar-label')).toHaveText(['ホーム', '次の一手', '定跡帳', '稽古', '設定']);
  await expect(page.getByTestId('tab-next-move')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('nm-sample')).toHaveCount(0);
  // 1 問も解いていないとき：次の問題のカードと「まだ解いていません」だけ
  await expect(page.getByTestId('nm-summary')).toHaveText('まだ解いていません');
  for (const id of ['nm-review', 'nm-history', 'nm-by-kind', 'nm-trend', 'nm-trend-empty', 'nm-summary-rate', 'nm-results', 'nm-stats-link']) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.getByTestId('nm-start')).toHaveText('問題を解く›');
  await expect(page.getByTestId('nm-unsolved')).toHaveCount(0); // ふだんは説明文を出さない

  // 1 問目：正解（解く前は種類・戦型を出さない。盤の画面にタブは出さない）
  await page.getByTestId('nm-start').click();
  await expect(page.getByTestId('tabbar')).toHaveCount(0);
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
  await plainAsk(page);
  await expect(page.getByTestId('nm-kind')).toHaveCount(0);
  const p1 = await currentProblem(page);
  await play(page, p1.answer);
  await expect(page.getByTestId('nm-result')).toHaveText('正解');
  // 正解は ● を描く
  await expect(page.getByTestId('nm-result').locator('circle')).toHaveCount(1);
  await expect(page.getByTestId('nm-line')).toHaveText(`正解 1／${p1.pv.length}手`);
  await expect(page.getByTestId('nm-kind')).toHaveText(p1.kind);
  await expect(page.getByTestId('nm-opening')).toHaveText(p1.opening);
  await expect(page.getByTestId('nm-next-review')).toHaveText('2週間後に復習');
  await expect(page.getByTestId('nm-hide')).toHaveCount(0);
  // 手の比べ：正解したときも、正解と惜しい手 2 つが評価値の高い順に並ぶ。選んでいるのは正解の行
  await expect(rows(page)).toHaveCount(1 + p1.miss!.length);
  await expect(rows(page).first()).toHaveAttribute('data-kind', 'answer');
  await expect(answerRow(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(answerRow(page)).toContainText('正解');
  await expect(answerRow(page)).toContainText('あなた');
  await expect(answerRow(page)).toContainText(evalLabel(p1.answerEval));
  if (gapOf(p1) !== null) await expect(answerRow(page)).toContainText(`2番目より ${gapOf(p1)} 良い`);
  else await expect(answerRow(page)).not.toContainText('2番目より');
  // 惜しい手の行を押すと咎め方の 1 手目から、正解の行を押すと本線の 1 手目から
  const best = p1.miss!.reduce((a, b) => (b.eval > a.eval ? b : a));
  await expect(missRows(page).first()).toContainText(evalLabel(best.eval));
  await missRows(page).first().click();
  await expect(page.getByTestId('nm-line')).toHaveText(`咎め方 1／${best.pv.length}手`);
  await expect(missRows(page).first()).toHaveAttribute('aria-pressed', 'true');
  await expect(answerRow(page)).toHaveAttribute('aria-pressed', 'false');
  await answerRow(page).click();
  await expect(page.getByTestId('nm-line')).toHaveText(`正解 1／${p1.pv.length}手`);
  for (const row of await rows(page).all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(48);
  // ‹ › でたどる
  await page.getByTestId('nm-first').click();
  await expect(page.getByTestId('nm-line')).toHaveText(`正解 0／${p1.pv.length}手`);
  await page.getByTestId('nm-last').click();
  await expect(page.getByTestId('nm-line')).toHaveText(`正解 ${p1.pv.length}／${p1.pv.length}手`);
  await page.getByTestId('nm-next').click();

  // 2 問目以降：惜しい手のある問題が来るまで答えを見て進む（まちがい）
  let gaveUp = 0;
  let missed: Problem | null = null;
  for (let i = 0; i < PROBLEMS.length - 1 && !missed; i++) {
    await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
    const p = await currentProblem(page);
    if (p.miss) {
      await play(page, p.miss[0].move);
      missed = p;
    } else {
      await page.getByTestId('nm-giveup').click();
      await expect(page.getByTestId('nm-result')).toHaveText('× 答えを見ました');
      gaveUp++;
      await page.getByTestId('nm-next').click();
    }
  }
  expect(missed).not.toBeNull();
  await expect(page.getByTestId('nm-result')).toContainText('はまちがい');
  await expect(page.getByTestId('nm-line')).toHaveText(`咎め方 1／${missed!.miss![0].pv.length}手`);
  await expect(page.getByTestId('nm-next-review')).toHaveText('明日 復習');
  await expect(myRow(page)).toHaveAttribute('data-kind', 'miss');
  await expect(myRow(page)).toHaveAttribute('aria-pressed', 'true');
  await answerRow(page).click();
  await expect(page.getByTestId('nm-line')).toHaveText(`正解 1／${missed!.pv.length}手`);
  await page.getByTestId('nm-next').click();
  // もう 1 問：答えを見る
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
  await page.getByTestId('nm-giveup').click();
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'answer');
  // 答えを見たときは「あなた」の行を足さない。正解の行を選び、盤は問題の局面
  await expect(myRow(page)).toHaveCount(0);
  await expect(answerRow(page)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('nm-line')).toContainText('正解 0／');
  const wrong = 2 + gaveUp;
  const solved = wrong + 1;

  // タブ：全体の正答率・今日解いた数・最近の結果（種類別と移り変わりの折れ線は無い）
  await page.getByTestId('nm-back').click();
  await expect(page.getByTestId('nm-start')).toBeEnabled();
  await expect(page.getByTestId('nm-summary-rate')).toHaveText(`${Math.round(100 / solved)}%`);
  await expect(page.getByTestId('nm-summary-count')).toHaveText(`1／${solved}問 正解`);
  await expect(page.getByTestId('nm-today')).toHaveText(`${solved}問`);
  await expect(page.getByTestId('nm-recent-chip')).toHaveCount(solved);
  await expect(page.getByTestId('nm-recent-chip').first()).toHaveAttribute('data-ok', '1');
  await expect(page.getByTestId('nm-recent-chip').first()).toContainText('1');
  await expect(page.getByTestId('nm-by-kind')).toHaveCount(0);
  await expect(page.getByTestId('nm-trend')).toHaveCount(0);
  for (const text of ['苦手な種類', '最近20問']) await expect(page.locator('body')).not.toContainText(text);
  // まちがえた日には、復習に出ない。今日の復習が無ければ［先に復習］と次の予定日
  await expect(page.getByTestId('nm-review')).toHaveText('先に復習 ›');
  await expect(page.getByTestId('nm-review-last')).toHaveText('前回：まだ');
  // 「履歴 ›」は見出しの右、「成績 ›」は最近の結果の右。どれも 44px 以上
  for (const id of ['nm-review', 'nm-history', 'nm-stats-link', 'nm-start']) expect((await page.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(44);

  // 翌日：まちがえた問題が今日の復習に入る。全部正解する → 終わり
  await ageRecords(page, 1);
  await expect(page.getByTestId('nm-review')).toHaveText(`${wrong}問 ›`);
  await page.getByTestId('nm-review').click();
  for (let i = 0; i < wrong; i++) {
    await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
    await expect(page.getByTestId('nm-title')).toContainText(`次の一手 ${i + 1}問目（あと ${wrong - i - 1}問）`);
    await expect(page.getByTestId('nm-title')).toContainText('復習');
    await plainAsk(page, 0);
    await play(page, (await currentProblem(page)).answer);
    await expect(page.getByTestId('nm-result')).toHaveText('正解');
    await expect(page.getByTestId('nm-next-review')).toHaveText('2週間後に復習');
    await page.getByTestId('nm-next').click();
  }
  await expect(page.getByTestId('nm-finished')).toContainText('今日の復習は終わりました');
  // いちばん近い予定は、きのう正解した 1 問目（13 日後）
  await expect(page.getByTestId('nm-finished-next')).toHaveText(`次は ${dateAfter(13)}`);
  await expect(page.getByTestId('nm-finished-continue')).toHaveText('先に復習する');
  await page.getByTestId('nm-finished-tab').click();
  await page.getByTestId('nm-stats-link').click();

  // 成績：解いた数の棒と、初めての答えの正答率（復習の答えは入れない）
  await expect(page.getByTestId('nm-stats-solved')).toHaveText(`${solved}／${PROBLEMS.length}問`);
  await expect(page.getByTestId('nm-progress')).toHaveAttribute('aria-label', `${PROBLEMS.length}問中 ${solved}問`);
  await expect(page.getByTestId('nm-stats-rate')).toHaveText(`${Math.round(100 / solved)}%`);
  await expect(page.getByTestId('nm-stats-summary')).toContainText('初めての答え');
  for (const text of ['平均の時間', '復習で正解']) await expect(page.locator('body')).not.toContainText(text);
  if (solved <= 20) await expect(page.getByTestId('nm-trend-empty')).toContainText(`あと ${21 - solved}問で出ます`);
  await expect(page.getByTestId('nm-by-kind').getByTestId('nm-rate-row')).not.toHaveCount(0);
  // 5 問未満の行は棒を出さず「あと n問で出ます」。5 問以上の行は割合と数
  for (const text of await page.getByTestId('nm-rate-row').allInnerTexts()) {
    const count = /（(\d+)問）/.exec(text);
    if (count) expect(Number(count[1])).toBeGreaterThanOrEqual(5);
    else expect(text).toMatch(/あと [1-4]問で出ます/);
  }
  await expect(page.getByTestId('nm-rate-row').filter({ hasText: '問で出ます' })).not.toHaveCount(0);
  // 難易度のある問題が 1 問も無いので、難易度別は出さない
  expect(PROBLEMS.some((q) => q.level)).toBe(false);
  await expect(page.getByTestId('nm-by-level')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: '難易度別' })).toHaveCount(0);
  await expect(page.getByTestId('tab-next-move')).toHaveAttribute('aria-current', 'page');

  // 外した印が無ければ、成績に「外した問題」は出ない
  await expect(page.getByTestId('nm-hidden')).toHaveCount(0);
  // 外した印がある（解いた問題と、まだ解いていない問題の 1 つずつ）：出題せず、成績にも数えない。成績の［全部戻す］で戻る
  const done = new Set((await storedRecords(page)).map((r) => r.problemId));
  await hideProblem(page, p1.id);
  await hideProblem(page, PROBLEMS.find((q) => !done.has(q.id))!.id);
  await expect(page.getByTestId('nm-stats-solved')).toHaveText(`${solved - 1}／${PROBLEMS.length - 2}問`);
  await page.getByTestId('nm-stats-back').click();
  await expect(page.getByTestId('nm-start')).toBeEnabled();
  await page.getByTestId('nm-stats-link').click();
  await expect(page.getByTestId('nm-hidden')).toContainText('外した問題 2問');
  await page.getByTestId('nm-hidden-restore').click();
  await expect(page.getByTestId('nm-hidden')).toHaveCount(0);
  await expect(page.getByTestId('nm-stats-solved')).toHaveText(`${solved}／${PROBLEMS.length}問`);
});

test('2 つ目の惜しい手（読みの 3 位）でも、その手の咎め方が出る', async ({ page }) => {
  await page.goto('./#/next-move/play');
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
  const p = await currentProblem(page);
  const second = p.miss![1];
  await play(page, second.move);
  await expect(page.getByTestId('nm-result')).toContainText('はまちがい');
  await expect(page.getByTestId('nm-line')).toHaveText(`咎め方 1／${second.pv.length}手`);
  await expect(myRow(page)).toContainText('あなた');
  await expect(myRow(page)).toContainText(evalLabel(second.eval));
  await expect(myRow(page)).toHaveAttribute('aria-pressed', 'true');
});

test.describe('低い画面（360×640）', () => {
  test.use({ viewport: { width: 360, height: 640 } });
  test('いちばん下の惜しい手でまちがえると、その行が見える所まで一覧の中が動く', async ({ page }) => {
    // 惜しい手の低い方（手の比べの 3 行目）
    const index = 0;
    await openProblem(page, index);
    const p = PROBLEMS[index];
    const worst = p.miss!.reduce((a, b) => (b.eval < a.eval ? b : a));
    await play(page, worst.move);
    await expect(rows(page).last()).toHaveAttribute('aria-pressed', 'true');
    const list = (await page.getByTestId('nm-compare').boundingBox())!;
    await expect.poll(async () => {
      const row = (await rows(page).last().boundingBox())!;
      return row.y >= list.y - 1 && row.y + row.height <= list.y + list.height + 1;
    }).toBe(true);
    await expect(page.getByTestId('nm-next')).toBeInViewport({ ratio: 1 });
  });
});

// 盤は小さくしない（持ち主の判断 2026-12-04）。下限は v0.64.0 の実測（382・322・246・221・422）から、字体の違いの分を引いた値
test('盤の大きさは v0.64.0 より小さくしない', async ({ page }) => {
  const floors = [
    { width: 390, height: 844, min: 380 },
    { width: 390, height: 750, min: 312 },
    { width: 375, height: 667, min: 236 },
    { width: 360, height: 640, min: 220 },
    { width: 430, height: 932, min: 420 },
  ];
  await openProblem(page, 0);
  for (const f of floors) {
    await page.setViewportSize({ width: f.width, height: f.height });
    await expect.poll(async () => (await page.locator('[data-testid="nm-board"] svg.board').boundingBox())!.width, { message: `${f.width}×${f.height}` }).toBeGreaterThanOrEqual(f.min);
  }
});

test('ほかの手でまちがえると、いちばん下に押せない「あなた」の行。選んでいるのは正解の行で問題の局面', async ({ page }) => {
  await page.goto('./#/next-move/play');
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
  const p = await currentProblem(page);
  await play(page, otherMove(p));
  await expect(page.getByTestId('nm-result')).toContainText('はまちがい');
  await expect(rows(page)).toHaveCount(2 + p.miss!.length);
  const last = rows(page).last();
  await expect(last).toHaveAttribute('data-kind', 'mine');
  await expect(last).toContainText('あなた');
  await expect(last).toContainText('未調査');
  expect(await last.evaluate((e) => e.tagName)).not.toBe('BUTTON');
  await expect(page.getByTestId('nm-line')).toHaveText(`正解 0／${p.pv.length}手`);
  await expect(answerRow(page)).toHaveAttribute('aria-pressed', 'true');
  await last.click();
  await expect(page.getByTestId('nm-line')).toHaveText(`正解 0／${p.pv.length}手`);
  await answerRow(page).click();
  await expect(page.getByTestId('nm-line')).toHaveText(`正解 1／${p.pv.length}手`);
});

/** 番号の問題を最初に出す（無作為の代わりに番号で決める。記録の無いときだけ使える） */
async function openProblem(page: Page, index: number) {
  await page.addInitScript((r) => (Math.random = () => r), (index + 0.5) / PROBLEMS.length);
  await page.goto('./#/next-move/play');
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
  expect((await currentProblem(page)).id).toBe(PROBLEMS[index].id);
}

/** 画面上の位置（左上の点） */
async function corner(page: Page, selector: string) {
  const box = await page.locator(`[data-testid="nm-board"] ${selector}`).boundingBox();
  return box!;
}

/** そのマスの駒が下向き（180 度回して描いている）か */
async function upsideDown(page: Page, square: string) {
  const transform = await page.locator(`[data-testid="nm-board"] [data-square="${square}"] g.piece`).getAttribute('transform');
  return transform?.startsWith('rotate(180') ?? false;
}

/** 局面の中の、その側の駒があるマスを 1 つ */
function squareOf(sfen: string, color: Color): string {
  const position = Position.newBySFEN(sfen)!;
  for (let file = 1; file <= 9; file++) {
    for (let rank = 1; rank <= 9; rank++) {
      if (position.board.at(new Square(file, rank))?.color === color) return `${file}${rank}`;
    }
  }
  throw new Error('駒がありません');
}

const gote = (p: Problem) => p.sfen.split(' ')[1] === 'w';

for (const { name, index } of [
  { name: '盤の駒を動かす', index: PROBLEMS.findIndex((p) => gote(p) && p.answer[1] !== '*') },
  { name: '持ち駒を打つ', index: PROBLEMS.findIndex((p) => gote(p) && p.answer[1] === '*') },
]) {
  test(`後手番の問題は後手が手前（正解が${name}問題）。答えの画面も同じ向き`, async ({ page }) => {
    expect(index).toBeGreaterThanOrEqual(0);
    const p = PROBLEMS[index];
    await openProblem(page, index);
    await expect(page.getByTestId('nm-turn')).toHaveText('☖ 後手番');
    const wrap = page.locator('[data-testid="nm-board"] .board-wrap');
    await expect(wrap).toHaveAttribute('data-flipped', '1');
    // 左上が 1 九、右下が 9 一
    const topLeft = await corner(page, '[data-square="19"]');
    const bottomRight = await corner(page, '[data-square="91"]');
    for (const other of ['11', '91', '99']) {
      const box = await corner(page, `[data-square="${other}"]`);
      expect(box.x + 1).toBeGreaterThan(topLeft.x);
      expect(box.y + 1).toBeGreaterThan(topLeft.y);
    }
    expect(bottomRight.x).toBeGreaterThan(topLeft.x + 100);
    expect(bottomRight.y).toBeGreaterThan(topLeft.y + 100);
    // 駒台は上が先手・下が後手。数字は上が左から 1〜9、右が上から 九〜一。手前（後手）の駒が上向き
    expect((await corner(page, '[data-testid="hand-black"]')).y).toBeLessThan((await corner(page, '[data-testid="hand-white"]')).y);
    await expect(page.locator('[data-testid="nm-board"] .board-coord')).toHaveText(['1', '九', '2', '八', '3', '七', '4', '六', '5', '五', '6', '四', '7', '三', '8', '二', '9', '一']);
    expect(await upsideDown(page, squareOf(p.sfen, Color.WHITE))).toBe(false);
    expect(await upsideDown(page, squareOf(p.sfen, Color.BLACK))).toBe(true);
    // 持ち駒を選ぶと、手前（後手）の駒台に色が付く
    if (p.answer[1] === '*') {
      const mine = page.locator('[data-testid="nm-board"] [data-testid="hand-white"] button.hand-tap', { hasText: DROP_NAME[p.answer[0]] });
      await mine.click();
      await expect(mine).toHaveAttribute('aria-pressed', 'true');
      await mine.click();
      await expect(mine).toHaveAttribute('aria-pressed', 'false');
    }
    await play(page, p.answer);
    await expect(page.getByTestId('nm-result')).toHaveText('正解');
    // 手順をたどって手番が変わっても回さない
    for (const button of ['nm-first', 'nm-next-move', 'nm-next-move', 'nm-last']) {
      await page.getByTestId(button).click();
      await expect(wrap).toHaveAttribute('data-flipped', '1');
    }
  });
}

test('先手番の問題は先手が手前のまま', async ({ page }) => {
  const index = PROBLEMS.findIndex((p) => !gote(p));
  await openProblem(page, index);
  await expect(page.getByTestId('nm-turn')).toHaveText('☗ 先手番');
  await expect(page.locator('[data-testid="nm-board"] .board-wrap')).not.toHaveAttribute('data-flipped');
  const topLeft = await corner(page, '[data-square="91"]');
  const bottomRight = await corner(page, '[data-square="19"]');
  expect(bottomRight.x).toBeGreaterThan(topLeft.x + 100);
  expect(bottomRight.y).toBeGreaterThan(topLeft.y + 100);
  expect((await corner(page, '[data-testid="hand-white"]')).y).toBeLessThan((await corner(page, '[data-testid="hand-black"]')).y);
  expect(await upsideDown(page, squareOf(PROBLEMS[index].sfen, Color.WHITE))).toBe(true);
});

test('解いた履歴：一覧の行を押すと同じ問題をもう一度解けて、回数が増える', async ({ page }) => {
  await page.goto('./#/next-move');
  // 1 問も解いていないうちは「履歴 ›」を出さない
  await expect(page.getByTestId('nm-start')).toBeVisible();
  await expect(page.getByTestId('nm-history')).toHaveCount(0);
  // 1 問解く（答えを見る＝まちがい）
  await page.getByTestId('nm-start').click();
  const p = await currentProblem(page);
  await page.getByTestId('nm-giveup').click();
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'answer');
  await page.getByTestId('nm-back').click();

  // 一覧に 1 行（問題の局面の小さな盤。50問以下なので下の注は出さない）
  await page.getByTestId('nm-history').click();
  await expect(page.getByTestId('tab-next-move')).toHaveAttribute('aria-current', 'page');
  const row = page.getByTestId('nm-history-row');
  await expect(row).toHaveCount(1);
  await expect(row).toHaveAttribute('data-problem-id', p.id);
  await expect(row.getByTestId('board')).toHaveAttribute('data-sfen', p.sfen);
  await expect(row.getByTestId('nm-history-mark')).toHaveText('×');
  await expect(row.getByTestId('nm-history-date')).toHaveText(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
  await expect(row.getByTestId('nm-history-count')).toHaveText('1回 解いて 0回 正解');
  await expect(page.getByTestId('nm-history-note')).toHaveCount(0);
  // 絞り込みは最後の答えで分ける
  await page.getByTestId('nm-filter-ok').click();
  await expect(page.getByTestId('nm-history-empty')).toHaveText('まだありません。');
  await page.getByTestId('nm-filter-ng').click();
  await expect(row).toHaveCount(1);

  // 押すと同じ問題（解く前は種類・戦型を出さない）→ 正解 → 履歴に戻る
  await row.click();
  await expect(page.getByTestId('nm-title')).toContainText('履歴から');
  await expect(page.getByTestId('nm-title')).toContainText('次の一手は？');
  await plainAsk(page);
  await expect(page.getByTestId('nm-board')).toHaveAttribute('data-problem', p.id);
  await expect(page.getByTestId('nm-board').getByTestId('board')).toHaveAttribute('data-sfen', p.sfen);
  await expect(page.getByTestId('nm-kind')).toHaveCount(0);
  await play(page, p.answer);
  await expect(page.getByTestId('nm-result')).toHaveText('正解');
  await expect(page.getByTestId('nm-next')).toHaveText('履歴に戻る');
  await page.getByTestId('nm-next').click();
  await expect(row.getByTestId('nm-history-count')).toHaveText('2回 解いて 1回 正解');
  await expect(row.getByTestId('nm-history-mark')).toHaveAttribute('aria-label', '正解');
  await expect(row.getByTestId('nm-history-mark').locator('circle')).toHaveCount(1);
  // 保存した答え：1 回目は初めて、履歴から解いた 2 回目は初めてでない答え
  expect((await storedRecords(page)).sort((a, b) => a.at - b.at).map((r) => r.retry)).toEqual([false, true]);

  // 履歴から解いた正解が最後の答えになる（初めの正答率は変わらない）。戻るを押すとタブへ
  await page.getByTestId('nm-history-back').click();
  await expect(page.getByTestId('nm-summary-rate')).toHaveText('0%');
  await ageRecords(page, 1);
  await expect(page.getByTestId('nm-review')).toHaveText('先に復習 ›');

  // 外した問題と、無い id は「この問題はありません」
  await hideProblem(page, p.id);
  await page.goto('./#/next-move/history');
  await expect(page.getByTestId('nm-history-empty')).toBeVisible();
  for (const id of [p.id, 'p-nothing']) {
    await page.goto(`./#/next-move/problem/${id}`);
    await expect(page.getByTestId('nm-missing')).toContainText('この問題はありません。');
    await page.getByTestId('nm-missing-back').click();
    await expect(page.getByTestId('nm-history-empty')).toBeVisible();
  }
});

test('まだの問題を解き切ったら復習、今日の復習が無ければ先に復習', async ({ page }) => {
  await page.goto('./#/next-move');
  await expect(page.getByTestId('nm-summary')).toBeVisible();
  // 1 問を残して全部解いた形：きのうまちがえた 2 問、5 日前に正解した 1 問、残りは 2 日前に正解
  const [left, wrong1, wrong2, oldest, ...rest] = PROBLEMS;
  await seed(page, [
    { problemId: wrong1.id, daysAgo: 1, ok: false },
    { problemId: wrong2.id, daysAgo: 1, ok: false },
    { problemId: oldest.id, daysAgo: 5, ok: true },
    ...rest.map((p) => ({ problemId: p.id, daysAgo: 2, ok: true })),
  ]);
  await expect(page.getByTestId('nm-start')).toBeEnabled();
  await expect(page.getByTestId('nm-review')).toHaveText('2問 ›');
  // 最後の 1 問を解く → 解き切った画面から復習へ
  await page.getByTestId('nm-start').click();
  await expect(page.getByTestId('nm-board')).toHaveAttribute('data-problem', left.id);
  await play(page, left.answer);
  await page.getByTestId('nm-next').click();
  await expect(page.getByTestId('nm-finished')).toContainText('全部の問題を解きました');
  await expect(page.getByTestId('nm-finished-stats')).toBeVisible();
  await expect(page.getByTestId('nm-finished-continue')).toHaveText('復習する（2問）');
  // 主なボタンを押すと復習の 1 問目
  await page.getByTestId('nm-finished-continue').click();
  await expect(page.getByTestId('nm-title')).toContainText('復習');
  await expect(page.getByTestId('nm-board')).toHaveAttribute('data-problem', wrong1.id);
  // タブ：全部解いたら［問題を解く］は押せない。復習は復習のカードから（前回は今日）
  await page.getByTestId('nm-back').click();
  await expect(page.getByTestId('nm-start')).toBeDisabled();
  await expect(page.getByTestId('nm-unsolved')).toHaveText('全部の問題を解きました');
  await expect(page.getByTestId('nm-review')).toHaveText('2問 ›');
  await expect(page.getByTestId('nm-review-last')).toHaveText('前回：まだ');
  // 前の版の「解き直し」の URL は復習の画面
  await page.goto('./#/next-move/retry');
  await expect(page.getByTestId('nm-title')).toContainText('復習');
  for (const p of [wrong1, wrong2]) {
    await expect(page.getByTestId('nm-board')).toHaveAttribute('data-problem', p.id);
    await play(page, p.answer);
    await page.getByTestId('nm-next').click();
  }
  await expect(page.getByTestId('nm-finished-next')).toHaveText(`次は ${dateAfter(9)}`);
  // 主なボタンを押すと先に復習の 1 問目
  await page.getByTestId('nm-finished-continue').click();
  await expect(page.getByTestId('nm-title')).toContainText('先に復習');
  await expect(page.getByTestId('nm-board')).toHaveAttribute('data-problem', oldest.id);
  // タブ：今日の復習が無ければ復習のカードが［先に復習］。予定日の近い順（5 日前に正解した問題から）
  await page.getByTestId('nm-back').click();
  await expect(page.getByTestId('nm-start')).toBeDisabled();
  await expect(page.getByTestId('nm-review')).toHaveText('先に復習 ›');
  await page.getByTestId('nm-review').click();
  await expect(page.getByTestId('nm-title')).toContainText('先に復習');
  await expect(page.getByTestId('nm-board')).toHaveAttribute('data-problem', oldest.id);
  await plainAsk(page, 0);
  await page.getByTestId('nm-giveup').click();
  await expect(page.getByTestId('nm-next-review')).toHaveText('明日 復習');
  await page.getByTestId('nm-next').click();
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
  await expect(page.getByTestId('nm-board')).not.toHaveAttribute('data-problem', oldest.id);
  // アプリを開いたまま日をまたいでも、画面に戻ったときに数え直す
  await page.getByTestId('nm-back').click();
  await expect(page.getByTestId('nm-review')).toHaveText('先に復習 ›');
  await page.clock.setSystemTime(Date.now() + 86400000);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByTestId('nm-review')).toHaveText('1問 ›');
});

test('復習の途中で日をまたぐと、終わりの画面の［復習する］で同じ画面から始め直せる', async ({ page }) => {
  await page.goto('./#/next-move');
  await expect(page.getByTestId('nm-summary')).toBeVisible();
  await seed(page, [{ problemId: PROBLEMS[0].id, daysAgo: 1, ok: false }]);
  await page.getByTestId('nm-review').click();
  await page.getByTestId('nm-giveup').click();
  await page.clock.setSystemTime(Date.now() + 86400000);
  await page.getByTestId('nm-next').click();
  await expect(page.getByTestId('nm-finished-continue')).toHaveText('復習する（1問）');
  await page.getByTestId('nm-finished-continue').click();
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
  await expect(page.getByTestId('nm-board')).toHaveAttribute('data-problem', PROBLEMS[0].id);
});

test.describe('タブと成績の図（390×844）', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  test('最近の結果は 8 問ずつめくれて最新の 1 枚から・成績の移り変わりの折れ線。カードは下のタブの上に入る', async ({ page }) => {
    await page.goto('./#/next-move');
    await expect(page.getByTestId('nm-summary')).toBeVisible();
    // 45 問：最近の結果は 9〜45 問目の 5 枚（最新の 41〜45 は途中の 1 枚）。今日の 3 問は今日解いた数に入る
    const list = PROBLEMS.slice(0, 45);
    const ok = (i: number) => (i < 25 ? i % 2 === 0 : i < 38);
    await seed(page, list.map((p, i) => ({ problemId: p.id, daysAgo: i < 42 ? 1 - i / 1000 : 0, ok: ok(i) })));
    const okAll = list.filter((_, i) => ok(i)).length;
    await expect(page.getByTestId('nm-summary-rate')).toHaveText(`${Math.round((100 * okAll) / 45)}%`);
    await expect(page.getByTestId('nm-summary-count')).toHaveText(`${okAll}／45問 正解`);
    await expect(page.getByTestId('nm-today')).toHaveText('3問');
    await expect(page.getByTestId('nm-recent-page')).toHaveCount(5);
    await expect(page.getByTestId('nm-recent-chip')).toHaveCount(37);
    await expect(page.getByTestId('nm-recent-chip').first()).toContainText('9');
    await expect(page.getByTestId('nm-recent-chip').last()).toContainText('45');
    await expect(page.locator('[data-testid="nm-recent-chip"][data-ok="1"] circle')).toHaveCount(list.slice(8).filter((_, i) => ok(i + 8)).length);
    // 開いたときは最新の 1 枚（41〜45 問目）が見えていて、点は最後が選ばれている
    const pages = page.getByTestId('nm-recent');
    const visible = async () => {
      const frame = (await pages.boundingBox())!;
      const boxes = await page.getByTestId('nm-recent-chip').evaluateAll((es) => es.map((e) => [e.textContent, e.getBoundingClientRect().left] as const));
      return boxes.filter(([, x]) => x >= frame.x - 1 && x < frame.x + frame.width).map(([t]) => t);
    };
    await expect.poll(visible).toEqual(['41', '42', '43', '44', '45']);
    await expect(page.locator('[data-testid="nm-recent-dots"] span.on')).toHaveCount(1);
    await expect(page.locator('[data-testid="nm-recent-dots"] span').last()).toHaveClass('on');
    // 1 枚前へめくる（横のスクロール）
    await pages.evaluate((e) => e.scrollBy({ left: -e.clientWidth }));
    await expect.poll(visible).toEqual(['33', '34', '35', '36', '37', '38', '39', '40']);
    await expect(page.locator('[data-testid="nm-recent-dots"] span').nth(3)).toHaveClass('on');
    // タブ：種類別も移り変わりの折れ線も無い。カードは 5 枚とも下のタブの上に入り、横にはみ出さない
    await expect(page.getByTestId('nm-by-kind')).toHaveCount(0);
    await expect(page.getByTestId('nm-trend')).toHaveCount(0);
    const tabbar = (await page.getByTestId('tabbar').boundingBox())!;
    for (const id of ['nm-history', 'nm-start', 'nm-summary', 'nm-results', 'nm-review', 'nm-search']) {
      const box = (await page.getByTestId(id).boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(tabbar.y);
    }
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    await page.getByTestId('nm-stats-link').click();
    await expect(page.getByTestId('nm-trend-dot')).toHaveCount(3);
    await expect(page.getByTestId('nm-trend-dot').last()).toHaveClass(/partial/);
    await expect(page.getByTestId('nm-trend-dot').first()).not.toHaveClass(/partial/);
    await expect(page.getByTestId('nm-trend')).toContainText('41〜');
    await expect(page.getByTestId('nm-by-kind').getByTestId('nm-rate-row')).not.toHaveCount(0);
    await expect(page.getByTestId('nm-hidden')).toHaveCount(0);
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
});

test.describe('タブは 1 画面に収まる（360×740）', () => {
  test.use({ viewport: { width: 360, height: 740 } });
  // 持ち主の依頼 2026-12-08：最近の結果のカードを詰めて、5 枚のカードがページのスクロール無しに収まる
  test('解いた記録と復習があっても、ページ全体がスクロールしない', async ({ page }) => {
    await page.goto('./#/next-move');
    await expect(page.getByTestId('nm-summary')).toBeVisible();
    await seed(page, PROBLEMS.slice(0, 20).map((p, i) => ({ problemId: p.id, daysAgo: 3, ok: i % 3 !== 0 })));
    await expect(page.getByTestId('nm-review')).toBeVisible();
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => document.scrollingElement!.scrollHeight - document.scrollingElement!.clientHeight)).toBeLessThanOrEqual(0);
    const tabbar = (await page.getByTestId('tabbar').boundingBox())!;
    const search = (await page.getByTestId('nm-search').boundingBox())!;
    expect(search.y + search.height).toBeLessThanOrEqual(tabbar.y);
  });
});

test('解いた履歴：50問を超えたら直近だけを出し、後手番の小さな盤は後手が手前', async ({ page }) => {
  await page.goto('./#/next-move');
  await expect(page.getByTestId('nm-summary')).toBeVisible();
  // 51 問を解いた記録を作る（古い順。いちばん新しいのは後手番の問題）
  const newest = PROBLEMS.find(gote)!;
  const older = PROBLEMS.filter((p) => p.id !== newest.id).slice(0, 50);
  await page.evaluate(
    (ids) =>
      new Promise<void>((resolve) => {
        const r = indexedDB.open('joban-tree');
        r.onsuccess = () => {
          const tx = r.result.transaction('nextMove', 'readwrite');
          ids.forEach((problemId, i) => tx.objectStore('nextMove').put({ id: `a-seed-${i}`, problemId, at: Date.UTC(2026, 11, 1) + i * 60000, ok: true, ms: 1000, retry: false }));
          tx.oncomplete = () => resolve();
        };
      }),
    [...older.map((p) => p.id), newest.id],
  );
  await page.reload();
  await page.getByTestId('nm-history').click();
  const rows = page.getByTestId('nm-history-row');
  await expect(rows).toHaveCount(50);
  await expect(page.getByTestId('nm-history-note')).toHaveText('直近 50問を出しています。');
  await expect(rows.first()).toHaveAttribute('data-problem-id', newest.id);
  await expect(rows.first().locator('.board-wrap')).toHaveAttribute('data-flipped', '1');
  // いちばん古い 1 問は出ない
  await expect(page.locator(`[data-testid="nm-history-row"][data-problem-id="${older[0].id}"]`)).toHaveCount(0);
  // 下の行の盤は、画面の近くに来てから描く
  await expect(rows.last().getByTestId('board')).toHaveCount(0);
  await rows.last().scrollIntoViewIfNeeded();
  await expect(rows.last().getByTestId('board')).toBeVisible();
  // 解かずに戻ったときは、元のスクロールの位置のまま
  const id = (await rows.last().getAttribute('data-problem-id'))!;
  await rows.last().click();
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
  await page.getByTestId('nm-back').click();
  await expect(rows.last()).toBeInViewport();
  // 下の行を解いて戻ると、その問題がいちばん上で、画面に見えている
  await rows.last().click();
  await page.getByTestId('nm-giveup').click();
  await page.getByTestId('nm-next').click();
  await expect(rows.first()).toHaveAttribute('data-problem-id', id);
  await expect(rows.first()).toBeInViewport();
});

test('問題を探す：戦型・手筋・状態で絞り込み、続けて解ける。ここから解いた答えは正答率に入らない', async ({ page }) => {
  await page.goto('./#/next-move');
  // 1 問も解いていなくても、問題を探すのカードは出る
  await expect(page.getByTestId('nm-search-card')).toContainText(`全${PROBLEMS.length}問`);
  await page.getByTestId('nm-search').click();
  await expect(page.getByTestId('tab-next-move')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('nm-search-count')).toHaveText(`${PROBLEMS.length}問`);
  // 行は問題集の並び。まだの問題にも手筋の札を出す
  const rows = page.getByTestId('nm-search-row');
  await expect(rows.first()).toHaveAttribute('data-problem-id', PROBLEMS[0].id);
  await expect(rows.first()).toContainText('No.1');
  await expect(rows.first()).toContainText(PROBLEMS[0].kind);
  await expect(rows.first().getByTestId('nm-search-mark')).toHaveText('まだ');

  // 戦型と手筋で絞る（札の数は、ほかの絞り込みを当てた数）
  const p0 = PROBLEMS[0];
  const hits = PROBLEMS.filter((p) => p.opening === p0.opening && p.kind === p0.kind);
  await page.getByTestId('nm-search-opening').getByRole('button', { name: new RegExp(`^${p0.opening}`) }).click();
  await page.getByTestId('nm-search-kind').getByRole('button', { name: new RegExp(`^${p0.kind}`) }).click();
  await expect(page.getByTestId('nm-search-count')).toHaveText(`${hits.length}問`);
  await expect(rows).toHaveCount(hits.length);
  await expect(page.getByTestId('nm-search-kind').getByRole('button', { name: new RegExp(`^${p0.kind}`) })).toContainText(String(hits.length));

  // 続けて解く：一覧の並びで、見出しは「問題を探す 1問目（あと n問）」。解く前は札を出さない
  await page.getByTestId('nm-search-play').click();
  await expect(page.getByTestId('nm-title')).toContainText(`問題を探す 1問目（あと ${hits.length - 1}問）`);
  await plainAsk(page);
  expect((await currentProblem(page)).id).toBe(hits[0].id);
  await page.getByTestId('nm-giveup').click();
  await expect(page.getByTestId('nm-next')).toHaveText('次の問題へ');
  await page.getByTestId('nm-next').click();
  expect((await currentProblem(page)).id).toBe(hits[1].id);
  await play(page, hits[1].answer);
  await expect(page.getByTestId('nm-result')).toHaveText('正解');

  // 一覧に戻ると、同じ絞り込みのまま、状態が変わっている
  await page.getByTestId('nm-back').click();
  await expect(page.getByTestId('nm-search-count')).toHaveText(`${hits.length}問`);
  await expect(page.locator(`[data-problem-id="${hits[0].id}"]`).getByTestId('nm-search-mark')).toHaveText('×');
  await expect(page.locator(`[data-problem-id="${hits[1].id}"]`).getByTestId('nm-search-mark')).toHaveAttribute('aria-label', '正解');
  await page.getByTestId('nm-search-status-ng').click();
  await expect(rows).toHaveCount(1);

  // 行を押すとその 1 問：見出しは「問題を探す」、主なボタンは［一覧に戻る］
  await rows.first().click();
  await expect(page.getByTestId('nm-title')).toContainText('問題を探す');
  await expect(page.getByTestId('nm-board')).toHaveAttribute('data-problem', hits[0].id);
  await page.getByTestId('nm-giveup').click();
  await expect(page.getByTestId('nm-next')).toHaveText('一覧に戻る');
  await page.getByTestId('nm-next').click();
  await expect(page.getByTestId('nm-search-count')).toHaveText('1問');

  // 保存した答えはどれも正答率に入れない形。タブ：正答率と最近の結果は出さず、復習と履歴は出す。次の問題は減っている
  expect((await storedRecords(page)).map((r) => r.retry)).toEqual([true, true, true]);
  await page.getByTestId('nm-search-back').click();
  await expect(page.getByTestId('nm-summary')).toHaveCount(0);
  await expect(page.getByTestId('nm-results')).toHaveCount(0);
  await expect(page.getByTestId('nm-review')).toBeVisible();
  await expect(page.getByTestId('nm-history')).toBeVisible();
  await page.goto('./#/next-move/stats');
  await expect(page.getByTestId('nm-stats-solved')).toContainText(`0／${PROBLEMS.length}`);

  // 絞り込んだ問題を解き切ったら、終わりの画面から一覧へ。無い id は「この問題はありません」
  await page.goto('./#/next-move/search');
  await page.getByTestId('nm-search-status-ok').click();
  await page.getByTestId('nm-search-play').click();
  await page.getByTestId('nm-giveup').click();
  await page.getByTestId('nm-next').click();
  await expect(page.getByTestId('nm-finished')).toContainText('絞り込んだ問題をひと通り解きました。');
  await page.getByTestId('nm-finished-search').click();
  await expect(page.getByTestId('nm-search-empty')).toBeVisible();
  await page.goto('./#/next-move/search/problem/p-nothing');
  await expect(page.getByTestId('nm-missing')).toContainText('この問題はありません。');
  await expect(page.getByTestId('nm-missing-back')).toHaveText('一覧に戻る');
});

test('記録はバックアップに入り、読み込み直しても残る', async ({ page }) => {
  await page.goto('./#/next-move');
  await page.getByTestId('nm-start').click();
  await page.getByTestId('nm-giveup').click();
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'answer');
  await page.goto('./#/next-move');
  await page.reload();
  await expect(page.getByTestId('nm-start')).toBeEnabled();
  const data = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('joban-tree');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const all = await new Promise<unknown[]>((resolve) => {
      const r = db.transaction('nextMove').objectStore('nextMove').getAll();
      r.onsuccess = () => resolve(r.result);
    });
    return { version: db.version, all };
  });
  expect(data.version).toBe(8);
  expect(data.all).toHaveLength(1);
  expect(data.all[0]).toMatchObject({ ok: false, retry: false });
});

for (const size of [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 1180, height: 820 },
]) {
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size });
    test('解く画面と答えの画面が 1 画面に収まる', async ({ page }) => {
      // 札の文字がいちばん長い問題を出す（無作為の代わりに番号で決める）
      const length = (p: Problem) => p.kind.length + p.opening.length;
      const longest = PROBLEMS.reduce((best, p, i) => (length(p) > length(PROBLEMS[best]) ? i : best), 0);
      await page.addInitScript((r) => (Math.random = () => r), (longest + 0.5) / PROBLEMS.length);
      await page.goto('./#/next-move/play');
      await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
      expect((await currentProblem(page)).id).toBe(PROBLEMS[longest].id);
      await page.waitForTimeout(300);
      await fitsOneScreen(page);
      const askWidth = await page.locator('[data-testid="nm-board"] svg.board').evaluate((e) => e.getBoundingClientRect().width);
      // 惜しい手のある問題なら惜しい手（いちばん札が多い形）、無ければ答えを見る
      // ほかの手（手の比べがいちばん長い 4 行になる）
      const p = await currentProblem(page);
      await plainAsk(page);
      await play(page, otherMove(p));
      await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'answer');
      await page.waitForTimeout(300);
      await fitsOneScreen(page);
      // 答えの後も盤の大きさは変わらない。盤は 220px より小さくしない
      const answerWidth = await page.locator('[data-testid="nm-board"] svg.board').evaluate((e) => e.getBoundingClientRect().width);
      expect(Math.abs(answerWidth - askWidth)).toBeLessThanOrEqual(2);
      expect(answerWidth).toBeGreaterThanOrEqual(220);
      // 手の比べは、少なくとも 2 行が丸ごと見える。入りきらない分は一覧の中だけでスクロールする
      const list = (await page.getByTestId('nm-compare').boundingBox())!;
      expect(list.height).toBeGreaterThanOrEqual(96);
      expect(await page.locator('.nm-board-screen .tree-side').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
      // 一覧の枠は横にはみ出さず、行（と今の行の左の線）は枠の中
      expect(await page.getByTestId('nm-compare').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      expect((await answerRow(page).boundingBox())!.x).toBeGreaterThanOrEqual((await page.getByTestId('nm-compare').boundingBox())!.x - 0.5);
      // 行の中身は横にはみ出さない
      for (const row of await rows(page).all()) expect(await row.evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      // 本線は 11 手まで。最後まで進めても操作バーの文字が切れない
      await page.getByTestId('nm-last').click();
      expect(await page.getByTestId('nm-position').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      // ［次の問題へ］が画面の中（押せる）
      const next = await page.getByTestId('nm-next').boundingBox();
      expect(next!.y + next!.height).toBeLessThanOrEqual(size.height);

      // 解いた履歴：横にはみ出さず、1 行目が下のタブより上に見える。行は 48px 以上
      await page.goto('./#/next-move/history');
      const row = page.getByTestId('nm-history-row');
      await expect(row).toHaveCount(1);
      await expect(row.getByTestId('board')).toBeVisible();
      expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      const rowBox = (await row.boundingBox())!;
      const tabbar = (await page.getByTestId('tabbar').boundingBox())!;
      expect(rowBox.height).toBeGreaterThanOrEqual(48);
      expect(rowBox.y + rowBox.height).toBeLessThanOrEqual(tabbar.y);
      // 行は低く（スマホ縦 390×844 で 5 行ほど見える高さ）
      if (size.width === 390) expect(rowBox.height).toBeLessThanOrEqual(132);
      expect((await page.getByTestId('nm-filter-all').boundingBox())!.height).toBeGreaterThanOrEqual(44);
      // 履歴から解く画面と答えの画面
      await row.click();
      await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
      await page.waitForTimeout(300);
      await fitsOneScreen(page);
      if (p.miss) await play(page, p.miss[0].move);
      else await page.getByTestId('nm-giveup').click();
      await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'answer');
      await page.waitForTimeout(300);
      await fitsOneScreen(page);
      const back = (await page.getByTestId('nm-next').boundingBox())!;
      expect(back.y + back.height).toBeLessThanOrEqual(size.height);
    });
  });
}
