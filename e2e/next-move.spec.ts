// 次の一手（v0.62.0。持ち主と決めたこと 2026-12-03。仕様は .claude/rules/next-move.md）
// タブ → 解く → 正解 → 次へ → まちがい（惜しい手）→ 咎め方 → 答えを見る → 解き直し → 成績 → 外す・戻す。1 画面に収まる（360×640・390×844・iPad 横）
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { evalLabel, type Problem } from '../src/next-move/problems';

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

test('タブ → 解く（正解・惜しい手・答えを見る）→ 解き直し → 成績 → 外す・戻す', async ({ page }) => {
  await page.goto('./#/next-move');
  await expect(page.locator('.tabbar-label')).toHaveText(['定跡帳', '稽古', '次の一手', '実戦', '設定']);
  await expect(page.getByTestId('tab-next-move')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('nm-sample')).toHaveCount(0);
  await expect(page.getByTestId('nm-summary-solved')).toHaveText(`0／${PROBLEMS.length}`);
  await expect(page.getByTestId('nm-retry')).toBeDisabled();
  await expect(page.getByTestId('nm-start')).toHaveText(`問題を解く（まだ ${PROBLEMS.length}問）`);

  // 1 問目：正解（解く前は種類・戦型を出さない。盤の画面にタブは出さない）
  await page.getByTestId('nm-start').click();
  await expect(page.getByTestId('tabbar')).toHaveCount(0);
  await expect(page.getByTestId('nm-turn')).toContainText('次の一手は？');
  await expect(page.getByTestId('nm-kind')).toHaveCount(0);
  const p1 = await currentProblem(page);
  await play(page, p1.answer);
  await expect(page.getByTestId('nm-result')).toHaveText('◯ 正解');
  await expect(page.getByTestId('nm-line')).toHaveText(`正解 1／${p1.pv.length}手`);
  await expect(page.getByTestId('nm-kind')).toHaveText(p1.kind);
  await expect(page.getByTestId('nm-opening')).toHaveText(p1.opening);
  await expect(page.getByTestId('nm-to-retry')).toHaveCount(0);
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
  await expect(page.getByTestId('nm-to-retry')).toHaveText('解き直しに入れました');
  await page.getByTestId('nm-show-main').click();
  await expect(page.getByTestId('nm-line')).toHaveText(`正解 0／${missed!.pv.length}手`);
  await expect(page.getByTestId('nm-show-main')).toHaveCount(0);
  await page.getByTestId('nm-next').click();
  // もう 1 問：答えを見る
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
  await page.getByTestId('nm-giveup').click();
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'answer');
  const wrong = 2 + gaveUp;
  const solved = wrong + 1;

  // タブの集計・最近の札
  await page.getByTestId('nm-back').click();
  await expect(page.getByTestId('nm-summary-solved')).toHaveText(`${solved}／${PROBLEMS.length}`);
  await expect(page.getByTestId('nm-summary-retry')).toHaveText(`${wrong}問`);
  await expect(page.getByTestId('nm-recent-chip')).toHaveCount(solved);
  await expect(page.getByTestId('nm-recent-chip').first()).toHaveText('◯');

  // 解き直し：古い順に、全部正解する → 解き直しは無くなる
  await page.getByTestId('nm-retry').click();
  for (let i = 0; i < wrong; i++) {
    await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
    await expect(page.getByTestId('nm-title')).toContainText('解き直し');
    await play(page, (await currentProblem(page)).answer);
    await expect(page.getByTestId('nm-result')).toHaveText('◯ 正解');
    await page.getByTestId('nm-next').click();
  }
  await expect(page.getByTestId('nm-finished')).toContainText('解き直す問題はありません');
  await page.getByTestId('nm-finished-stats').click();

  // 成績：正答率は初めて解いたときの答え。解き直しは別に数える
  await expect(page.getByTestId('nm-stats-solved')).toHaveText(`${solved}／${PROBLEMS.length}問`);
  await expect(page.getByTestId('nm-stats-rate')).toHaveText(`${Math.round(100 / solved)}%`);
  await expect(page.getByTestId('nm-stats-retry')).toContainText(`解き直しで正解 ${wrong}／${wrong}`);
  await expect(page.getByTestId('nm-by-kind').getByTestId('nm-rate-row')).not.toHaveCount(0);
  await expect(page.getByTestId('tab-next-move')).toHaveAttribute('aria-current', 'page');

  // 外す：答えの画面で外すと、出題する問題の数が減る。成績の［全部戻す］で戻る
  await page.goto('./#/next-move');
  const before = PROBLEMS.length - solved;
  await page.getByTestId('nm-start').click();
  await page.getByTestId('nm-giveup').click();
  await page.getByTestId('nm-hide').click();
  await expect(page.getByTestId('nm-hide')).toHaveText('外しました（戻す）');
  await page.getByTestId('nm-back').click();
  await expect(page.getByTestId('nm-summary-solved')).toHaveText(`${solved}／${PROBLEMS.length - 1}`);
  await expect(page.getByTestId('nm-start')).toHaveText(before - 1 > 0 ? `問題を解く（まだ ${before - 1}問）` : '全部の問題を解きました');
  await page.getByTestId('nm-stats-link').click();
  await expect(page.getByTestId('nm-hidden')).toContainText('外した問題 1問');
  await page.getByTestId('nm-hidden-restore').click();
  await expect(page.getByTestId('nm-hidden')).toHaveCount(0);
  await expect(page.getByTestId('nm-stats-solved')).toHaveText(`${solved + 1}／${PROBLEMS.length}問`);
});

test('2 つ目の惜しい手（読みの 3 位）でも、その手の咎め方が出る', async ({ page }) => {
  await page.goto('./#/next-move/play');
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'ask');
  const p = await currentProblem(page);
  const second = p.miss![1];
  await play(page, second.move);
  await expect(page.getByTestId('nm-result')).toContainText('はまちがい');
  await expect(page.getByTestId('nm-line')).toHaveText(`咎め方 1／${second.pv.length}手`);
  await expect(page.getByTestId('nm-mine')).toContainText(evalLabel(second.eval));
});

test('記録はバックアップに入り、読み込み直しても残る', async ({ page }) => {
  await page.goto('./#/next-move');
  await page.getByTestId('nm-start').click();
  await page.getByTestId('nm-giveup').click();
  await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'answer');
  await page.goto('./#/next-move');
  await page.reload();
  await expect(page.getByTestId('nm-summary-retry')).toHaveText('1問');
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
      const p = await currentProblem(page);
      if (p.miss) await play(page, p.miss[0].move);
      else await page.getByTestId('nm-giveup').click();
      await expect(page.getByTestId('nm-card')).toHaveAttribute('data-phase', 'answer');
      await page.waitForTimeout(300);
      await fitsOneScreen(page);
      // 答えの後も盤の大きさは変わらない（スマホ縦）
      const answerWidth = await page.locator('[data-testid="nm-board"] svg.board').evaluate((e) => e.getBoundingClientRect().width);
      if (size.width < 768) expect(Math.abs(answerWidth - askWidth)).toBeLessThanOrEqual(2);
      // 本線は 11 手まで。最後まで進めても操作バーの文字が切れない
      await page.getByTestId('nm-last').click();
      expect(await page.getByTestId('nm-position').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(0);
      // ［次の問題へ］が画面の中（押せる）
      const next = await page.getByTestId('nm-next').boundingBox();
      expect(next!.y + next!.height).toBeLessThanOrEqual(size.height);
    });
  });
}
