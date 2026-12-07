// 定跡帳のタブの行を ≡ でドラッグして並び替える（持ち主の依頼と判断 2026-12-07「おすすめの通りで」）
import { expect, test, type Page } from '@playwright/test';
import type { Study } from '../src/tree/types';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

const study = (id: string, name: string, moves: string, patch: Partial<Study> = {}): Study => ({
  id,
  name,
  note: '',
  moves: moves.split(' '),
  mySide: 'black',
  createdAt: 1,
  updatedAt: 1,
  ...patch,
});
const A = study('s-a', '角道から', '7g7f 3c3d 2g2f 8c8d');
const W = study('s-w', '後手の研究', '7g7f 3c3d', { mySide: 'white' });
const YOKOFU = study('s-y', '横歩の研究', '7g7f 3c3d 2g2f 8c8d 2f2e 8d8e 6i7h 4a3b 2e2d 2c2d 2h2d 8e8f 8g8f 8b8f 2d3d 2b3c 3d3f');
const NEW = study('s-n', '後手の研究 2', '7g7f 3c3d 2g2f', { mySide: 'white' });

async function addStudies(page: Page, studies: Study[], total: number) {
  await page.getByTestId('study-import-file').setInputFiles({
    name: 's.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ app: 'joban-tree', kind: 'studies', version: 1, studies })),
  });
  await expect(page.getByTestId('study-count')).toHaveText(`研究手順 ${total} 本`);
}

/** ≡ を押さえて、別の行の上まで動かして離す（マウスの操作。指でも同じ Pointer Events） */
async function dragTo(page: Page, fromName: string, toName: string) {
  const handle = page.getByTestId('book-group').filter({ hasText: fromName }).getByTestId('sort-handle');
  const target = page.getByTestId('book-group').filter({ hasText: toName });
  const h = (await handle.boundingBox())!;
  const t = (await target.boundingBox())!;
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  // 少しずつ動かす（途中の行がずれていく）
  const steps = 8;
  const toY = t.y + t.height / 2 + (t.y > h.y ? 6 : -6);
  for (let i = 1; i <= steps; i++) await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2 + ((toY - h.y - h.height / 2) * i) / steps);
  await page.mouse.up();
}

const ORDER = [/横歩取り（先手番）/, /その他（後手番）/, /その他（先手番）/];

test('≡ をドラッグして並べ替えると、開き直しても同じ順。キーボードでも動かせる', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('isolation')).toHaveAttribute('data-state', 'isolated', { timeout: 30_000 });
  await addStudies(page, [A, W, YOKOFU], 3);
  const rows = page.getByTestId('book-group');
  await expect(rows).toHaveText(ORDER);

  // いちばん下の「その他（先手番）」をいちばん上へ
  await dragTo(page, 'その他（先手番）', '横歩取り（先手番）');
  await expect(rows).toHaveText([/その他（先手番）/, /横歩取り（先手番）/, /その他（後手番）/]);

  // 開き直しても同じ順
  await page.reload();
  await expect(rows).toHaveText([/その他（先手番）/, /横歩取り（先手番）/, /その他（後手番）/]);

  // キーボード：つまみで ↓ を押すと 1 つ下へ
  await rows.filter({ hasText: '横歩取り（先手番）' }).getByTestId('sort-handle').focus();
  await page.keyboard.press('ArrowDown');
  await expect(rows).toHaveText([/その他（先手番）/, /その他（後手番）/, /横歩取り（先手番）/]);

  // 行を押すと今まで通り定跡帳が開く
  await rows.filter({ hasText: '横歩取り（先手番）' }).getByTestId('book-group-open').click();
  await expect(page.getByTestId('book-title')).toContainText('横歩取り');
});

test('新しくできた定跡帳はいちばん下に出る', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('isolation')).toHaveAttribute('data-state', 'isolated', { timeout: 30_000 });
  await addStudies(page, [A, YOKOFU], 2);
  const rows = page.getByTestId('book-group');
  await dragTo(page, 'その他（先手番）', '横歩取り（先手番）');
  await expect(rows).toHaveText([/その他（先手番）/, /横歩取り（先手番）/]);
  // 「その他（後手番）」が新しくできる。並びにまだ無いので、いちばん下
  await addStudies(page, [W, NEW], 4);
  await expect(rows).toHaveText([/その他（先手番）/, /横歩取り（先手番）/, /その他（後手番）/]);
});
