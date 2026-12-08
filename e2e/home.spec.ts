// ホーム（v0.81.0、持ち主の判断 2026-12-08）：アプリを開くとホーム・下のタブの並び（実戦は隠す）・カードの数・続きから・1 画面に収まる。
// SHOTS=1 のときは screenshots/<大きさ>-home*.png も撮る
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import type { Problem } from '../src/next-move/problems';
import type { Study } from '../src/tree/types';

test.use({ hasTouch: true });

const G1 = '7g7f 3c3d 2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d 8e8f 8g8f 8b8f 2d3d 2b3c'.split(' ');
const STUDIES: Study[] = [
  { id: 's-a', name: '青野流 △6二玉型', note: '', moves: [...G1, '5i5h', '5a6b', '3g3f', '7a7b', '2i3g', '6c6d'], mySide: 'white', createdAt: 3, updatedAt: 3 },
  { id: 's-b', name: '青野流 △5二玉', note: '', moves: [...G1, '5i5h', '5a5b', '3g3f'], mySide: 'white', createdAt: 2, updatedAt: 2 },
  { id: 's-r', name: '青野流 △6二玉 △8二歩', note: '', moves: [...G1, '5i5h', '5a6b', '3g3f', 'P*8b', '3i3h', '7a7b'], mySide: 'white', createdAt: 1, updatedAt: 1 },
];
const NM = (JSON.parse(readFileSync(new URL('../src/data/next-move/problems.json', import.meta.url), 'utf8')) as { problems: Problem[] }).problems;
/** 解いた記録：8 問（2 問目と 5 問目がまちがい） */
const OKS = [true, false, true, true, false, true, true, true];

async function seed(page: Page) {
  await page.goto('./#/');
  await expect(page.getByTestId('isolation')).toHaveAttribute('data-state', 'isolated', { timeout: 30_000 });
  await page.getByTestId('study-import-file').setInputFiles({
    name: 's.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ app: 'joban-tree', kind: 'studies', version: 1, studies: STUDIES })),
  });
  await expect(page.getByTestId('study-count')).toHaveText(`研究手順 ${STUDIES.length} 本`);
  const now = Date.now();
  const rows = OKS.map((ok, i) => ({ id: `t-${i}`, problemId: NM[i].id, at: now - (OKS.length - i) * 60_000, ok, ms: 5000, retry: false }));
  await page.evaluate(
    (list) =>
      new Promise<void>((resolve) => {
        const r = indexedDB.open('joban-tree');
        r.onsuccess = () => {
          const tx = r.result.transaction('nextMove', 'readwrite');
          for (const x of list) tx.objectStore('nextMove').put(x);
          tx.oncomplete = () => resolve();
        };
      }),
    rows,
  );
}

async function shot(page: Page, name: string) {
  if (!process.env.SHOTS) return;
  await page.waitForTimeout(400);
  const v = page.viewportSize()!;
  await page.screenshot({ path: `screenshots/${v.width}x${v.height}-${name}.png` });
}

test('アプリを開くとホーム。タブは ホーム／次の一手／定跡帳／稽古／設定（実戦は出さない）', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('top-screen')).toBeVisible();
  await expect(page.getByTestId('tab-top')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('tabbar').getByRole('button')).toHaveText(['ホーム', '次の一手', '定跡帳', '稽古', '設定']);
  await expect(page.getByTestId('tab-games')).toHaveCount(0);
  // 定跡帳のタブは #/ のまま。ホームのタブは #/home
  await page.getByTestId('tab-studies').click();
  await expect(page).toHaveURL(/#\/$/);
  await page.getByTestId('tab-top').click();
  await expect(page).toHaveURL(/#\/home$/);
  await expect(page.getByTestId('top-screen')).toBeVisible();
  // 設定の目次に「実戦」の行は出さない
  await page.getByTestId('tab-settings').click();
  await expect(page.getByRole('button', { name: /^実戦/ })).toHaveCount(0);
});

test('ホームの数と、続きから・押した先', async ({ page }) => {
  await seed(page);
  // まだ定跡帳を開いていないので、続きからは出さない
  await page.goto('./#/home');
  await expect(page.getByTestId('top-continue')).toHaveCount(0);
  await expect(page.getByTestId('top-nm-rate')).toHaveText('75%');
  await expect(page.getByTestId('top-nm-today')).toHaveText('今日 8問');
  await expect(page.getByTestId('top-nm-recent').locator('.top-mark')).toHaveCount(8);
  await expect(page.getByTestId('top-practice-count')).toHaveText('3本');
  await expect(page.getByTestId('top-learned-count')).toHaveText('0／3本');
  await expect(page.getByTestId('top-books')).toContainText('1冊・研究 3本');

  // 定跡帳の盤で局面を動かすと、続きからに出る
  await page.goto(`./#/book/${encodeURIComponent('study:横歩取り|white')}/s-a/18`);
  await expect(page.getByTestId('kifu-current').or(page.locator('.move-bar')).first()).toBeVisible();
  await page.goto('./#/home');
  await expect(page.getByTestId('top-continue-name')).toHaveText('横歩取り');
  await expect(page.getByTestId('top-continue')).toContainText('18手目まで・青野流 △6二玉型');
  await shot(page, 'home');
  await page.getByTestId('top-continue-open').click();
  await expect(page).toHaveURL(/\/s-a\/18$/);

  // 次の一手の［問題を解く］・稽古の［始める］
  await page.goto('./#/home');
  await page.getByTestId('top-nm-start').click();
  await expect(page).toHaveURL(/#\/next-move\/play$/);
  await page.goto('./#/home');
  await page.getByTestId('top-practice-start').click();
  await expect(page).toHaveURL(/#\/practice\/play$/);
  await page.goto('./#/home');
  await page.getByTestId('top-books').click();
  await expect(page).toHaveURL(/#\/$/);
});

for (const size of [
  { width: 390, height: 844 },
  { width: 412, height: 800 },
  { width: 1180, height: 820 },
]) {
  test(`${size.width}x${size.height}：ホームのカードは 1 画面に収まる`, async ({ page }) => {
    await page.setViewportSize(size);
    await seed(page);
    await page.goto(`./#/book/${encodeURIComponent('study:横歩取り|white')}/s-a/22`);
    await expect(page.locator('.move-bar')).toBeVisible();
    await page.goto('./#/home');
    await expect(page.getByTestId('top-continue')).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    // カードの下の端が下のタブより上（バックアップ・同期の知らせは、出るときだけカードの下に足す）
    const cards = (await page.locator('.top-cards').boundingBox())!;
    const tabs = (await page.getByTestId('tabbar').boundingBox())!;
    await shot(page, 'home-fit');
    expect(cards.y + cards.height).toBeLessThanOrEqual(tabs.y);
  });
}
