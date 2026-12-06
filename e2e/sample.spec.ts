// サンプルの研究手順を入れる・定跡帳ごと消す（持ち主の依頼 2026-12-06）
import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

test('研究手順が無いときにサンプルを入れ、定跡帳の ⋯ から定跡帳ごと消す', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('isolation')).toHaveAttribute('data-state', 'isolated', { timeout: 30_000 });
  await expect(page.getByTestId('studies-empty')).toBeVisible();
  await page.getByTestId('sample-put').click();
  await expect(page.getByTestId('study-count')).toHaveText('研究手順 4 本');
  await expect(page.getByTestId('home-message')).toContainText('サンプルの研究手順 4 本を入れました');
  // 研究手順があるときは、サンプルのボタンは出さない
  await expect(page.getByTestId('sample-put')).toHaveCount(0);
  await expect(page.getByTestId('book-group')).toHaveCount(1);
  await expect(page.getByTestId('book-group')).toContainText('角換わり後手右玉（後手番）');

  await page.getByTestId('book-group-open').click();
  await page.getByTestId('book-menu').click();
  await page.getByTestId('book-delete-all').click();
  await expect(page.getByTestId('book-delete-all-text')).toContainText('研究手順 4 本を消します');
  await expect(page.getByTestId('book-delete-all-text')).toContainText('戦型「角換わり後手右玉」も消します');
  await page.getByTestId('book-delete-all-ok').click();

  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByTestId('home-message')).toContainText('定跡帳「角換わり後手右玉（後手番）」を消しました（研究手順 4 本と戦型「角換わり後手右玉」）');
  await expect(page.getByTestId('studies-empty')).toBeVisible();
  // 戦型も消えたので、もう一度入れられる
  await page.getByTestId('sample-put').click();
  await expect(page.getByTestId('study-count')).toHaveText('研究手順 4 本');
});
