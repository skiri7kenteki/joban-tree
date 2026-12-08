// デザインの見直し 2（v0.70.0。持ち主の依頼 `docs/claude/design-refresh-2.md`・判断 2026-12-05「全部おすすめで」）
// - 操作バーの指し手が切れない／候補の表は盤の下の枠の中（盤は見えたまま・大きさも同じ）／iPad 横の右は 1 つの欄／バックアップの知らせは 1 行
import { expect, test, type Page } from '@playwright/test';
import { STARTPOS_SFEN, applyUsiMove, sfenKey } from '../src/shogi/position';
import type { Study } from '../src/tree/types';

test.use({ hasTouch: true });

const MOVES = '7g7f 3c3d 2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d 8e8f 8g8f 8b8f 2d3d 2b3c 5i5h 5a6b'.split(' ');
const STUDY: Study = { id: 's-a', name: '青野流 △6二玉型', note: '', moves: MOVES, mySide: 'white', createdAt: 1, updatedAt: 1 };
const KEY = encodeURIComponent('study:横歩取り|white');

async function openBook(page: Page) {
  await page.goto('./#/');
  await expect(page.getByTestId('isolation')).toHaveAttribute('data-state', 'isolated', { timeout: 30_000 });
  await page.getByTestId('study-import-file').setInputFiles({
    name: 's.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ app: 'joban-tree', kind: 'studies', version: 1, studies: [STUDY] })),
  });
  await expect(page.getByTestId('study-count')).toHaveText('研究手順 1 本');
  const key = sfenKey(MOVES.slice(0, 17).reduce((sfen, m) => applyUsiMove(sfen, m)!.sfen, STARTPOS_SFEN));
  await page.evaluate(async (key) => {
    const req = indexedDB.open('joban-tree');
    const db: IDBDatabase = await new Promise((r) => (req.onsuccess = () => r(req.result)));
    await new Promise<void>((r) => {
      const tx = db.transaction('positions', 'readwrite');
      tx.objectStore('positions').put({ id: `white|${key}`, side: 'white', key, note: '', candidates: [{ move: '5a6b', mark: 'main' }, { move: '5a5b', mark: 'alt' }, { move: '1c1d', mark: 'bad' }], updatedAt: 1 });
      tx.oncomplete = () => r();
    });
    db.close();
  }, key);
  await page.goto(`./#/book/${KEY}/s-a/17`);
  await page.reload();
  await expect(page.getByTestId('book-table')).toBeVisible();
}

for (const [w, h] of [
  [360, 640],
  [390, 844],
  [1180, 820],
] as [number, number][]) {
  test(`${w}×${h}：指し手が切れない。候補の表は枠の中で、盤は同じ大きさ・1 画面`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await openBook(page);
    // 操作バーの真ん中は、長い指し手でも切れない
    for (const text of ['17手目 ▲5八玉', '117手目 △5三桂不成', '88手目 △同　飛成']) {
      const over = await page.getByTestId('study-position').evaluate((el, text) => {
        const old = el.textContent;
        el.textContent = text;
        const over = el.scrollWidth - el.clientWidth;
        el.textContent = old;
        return over;
      }, text);
      expect(over, text).toBeLessThanOrEqual(0);
    }
    await page.reload();
    await expect(page.getByTestId('book-table')).toBeVisible();
    await page.waitForTimeout(400);
    const before = (await page.getByTestId('board').boundingBox())!;
    await page.getByTestId('book-table').click();
    const panel = page.getByTestId('book-cand-panel');
    await expect(panel.getByTestId('cand-item')).toHaveCount(3);
    await expect(page.locator('dialog[open]')).toHaveCount(0);
    await page.waitForTimeout(300);
    const after = (await page.getByTestId('board').boundingBox())!;
    expect(after.width).toBeCloseTo(before.width, 0);
    expect(after.y).toBeCloseTo(before.y, 0);
    const el = await page.evaluate(() => ({ scroll: document.scrollingElement!.scrollHeight, client: document.scrollingElement!.clientHeight }));
    expect(el.scroll).toBeLessThanOrEqual(el.client);
    if (w > h) {
      // iPad 横：右は 1 つの欄。棋譜欄は候補の表の下で、画面の下の端の近くまで
      const kifu = (await page.getByTestId('kifu-panel').boundingBox())!;
      const box = (await panel.boundingBox())!;
      expect(kifu.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
      expect(h - (kifu.y + kifu.height)).toBeLessThan(24);
    }
    // ［戻る］で研究の一覧に戻る。局面が変わっても戻る
    await page.getByTestId('cand-close').click();
    await expect(page.getByTestId('study-book-list')).toBeVisible();
    await page.getByTestId('book-table').click();
    await page.getByTestId('study-prev').click();
    await expect(panel).toHaveCount(0);
  });
}

for (const w of [360, 375, 390]) {
  test(`${w} 幅：バックアップの知らせは 36px の 1 行で、押せる範囲は 44px`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: 740 });
    await page.goto('./#/');
    await expect(page.getByTestId('isolation')).toHaveAttribute('data-state', 'isolated', { timeout: 30_000 });
    const old = Date.now() - 90 * 24 * 60 * 60 * 1000;
    await page.getByTestId('study-import-file').setInputFiles({
      name: 's.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify({ app: 'joban-tree', kind: 'studies', version: 1, studies: [{ ...STUDY, createdAt: old, updatedAt: old }] })),
    });
    const nudge = page.getByTestId('backup-nudge');
    await expect(nudge).toBeVisible();
    expect((await nudge.boundingBox())!.height).toBeCloseTo(36, 0);
    for (const id of ['backup-nudge-open', 'backup-nudge-close']) expect((await page.getByTestId(id).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    const over = () => nudge.locator('.backup-nudge-text').evaluate((e) => e.scrollWidth - e.clientWidth);
    expect(await over()).toBeLessThanOrEqual(0);
    // かな・漢字がどれも 1 文字ぶんの幅の字体（iPhone など）でも切れない。Windows の既定の字体はかなが細いので、置きかえて確かめる
    await page.addStyleTag({ content: ":root { --font-sans: 'MS Gothic', sans-serif; }" });
    expect(await over()).toBeLessThanOrEqual(0);
  });
}

test('360×640〜412×800：研究手順をたどっていない案内が研究の行の上に出ても、盤は縮まない', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 800 });
  await openBook(page);
  await page.waitForTimeout(400);
  const normal = (await page.getByTestId('board').boundingBox())!;
  // 実戦から研究の外の局面を開いて 1 手戻る：研究の行があり、案内も出る
  await page.goto(`./#/book/${encodeURIComponent('study:hirate|white')}/m/${[...MOVES.slice(0, 16), '9g9f'].join('.')}`);
  await page.getByTestId('study-prev').click();
  await expect(page.getByTestId('book-head-empty')).toBeVisible();
  await expect(page.getByTestId('study-book-branch')).not.toHaveCount(0);
  await page.waitForTimeout(400);
  expect((await page.getByTestId('board').boundingBox())!.width).toBeGreaterThanOrEqual(normal.width - 1);
});

test('候補の表を開いたまま画面を回しても、1 画面に収まる', async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1180 });
  await openBook(page);
  await page.getByTestId('book-table').click();
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.waitForTimeout(500);
  const bar = (await page.getByTestId('study-nav').boundingBox())!;
  expect(bar.y + bar.height).toBeLessThanOrEqual(820);
  // iPad 横の［戻る］は、欄の上で切れずに 44px 押せる
  const hit = await page.getByTestId('cand-close').evaluate((el) => {
    const r = el.getBoundingClientRect();
    const x = r.x + r.width / 2;
    const at = (y: number) => document.elementFromPoint(x, y) === el;
    let top = r.y + r.height / 2;
    let bottom = top;
    while (at(top - 0.5)) top -= 0.5;
    while (at(bottom + 0.5)) bottom += 0.5;
    return bottom - top;
  });
  expect(hit).toBeGreaterThanOrEqual(44);
});
