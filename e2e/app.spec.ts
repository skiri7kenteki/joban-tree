// アプリそのもの：ホーム画面に追加するための manifest・アイコン・名前
import { expect, test } from '@playwright/test';

test('ホーム画面に追加するための manifest とアイコンがある', async ({ page, request }) => {
  await page.goto('./#/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href).toBe('/joban-tree/manifest.webmanifest');
  const manifest = await (await request.get(href!)).json();
  expect(manifest.display).toBe('standalone');
  for (const icon of manifest.icons) {
    const res = await request.get(`/joban-tree/${icon.src}`);
    expect(res.ok()).toBe(true);
  }
  // v0.79.0：将棋ラボのロゴ（紙の色の地）。ブラウザのタブのアイコンも同じロゴ（icon.svg の中に小さい PNG）
  expect(manifest.background_color).toBe('#f8ecd4');
  const tabIcon = await page.locator('link[rel="icon"]').getAttribute('href');
  expect(tabIcon).toBe('/joban-tree/icon.svg');
  const svg = await (await request.get(tabIcon!)).text();
  expect(svg).toContain('data:image/png;base64,');
  expect(svg).not.toContain('fill="#f6f1e6"');
  // v0.77.0：表示名は「将棋ラボ」（v0.29.0〜v0.76 は「将棋定跡帳」）（URL・保存場所・ファイルの app は joban-tree のまま）
  expect(manifest.name).toBe('将棋ラボ');
  expect(manifest.short_name).toBe('将棋ラボ');
  await expect(page).toHaveTitle('将棋ラボ');
  await expect(page.locator('meta[name="apple-mobile-web-app-title"]')).toHaveAttribute('content', '将棋ラボ');
  // v0.29.0：一覧の絞り込みの欄はやめた
  await expect(page.locator('input[type="search"]')).toHaveCount(0);
});
