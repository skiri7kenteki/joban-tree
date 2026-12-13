// サンプルの研究手順（研究手順の無い端末には自動で 1 回だけ）・定跡帳ごと消す（持ち主の依頼 2026-12-06）
import { expect, test } from '@playwright/test';

// この spec だけは「決め終えた」の印を入れずに始める（playwright.config.ts の storageState を空にする）
test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, storageState: { cookies: [], origins: [] } });

const NAME = '角換わり後手右玉（サンプル）';

test('研究手順の無い端末にはサンプルが自動で入り、定跡帳の ⋯ から定跡帳ごと消すと、もう自動では入らない', async ({ page }) => {
  await page.goto('./#/');
  await expect(page.getByTestId('isolation')).toHaveAttribute('data-state', 'isolated', { timeout: 30_000 });
  await expect(page.getByTestId('study-count')).toHaveText('研究手順 4 本');
  await expect(page.getByTestId('home-message')).toContainText(`サンプルの研究手順 4 本を「${NAME}」に入れました`);
  await expect(page.getByTestId('book-group')).toHaveCount(1);
  await expect(page.getByTestId('book-group')).toContainText(`${NAME}先手番`);
  // 先手番の研究なので、後手の変化は食い違いにならない
  await expect(page.getByTestId('conflict-notice')).toHaveCount(0);

  await page.getByTestId('book-group-open').click();
  await page.getByTestId('book-menu').click();
  await page.getByTestId('book-delete-all').click();
  await expect(page.getByTestId('book-delete-all-text')).toContainText('研究手順 4 本を消します');
  await expect(page.getByTestId('book-delete-all-text')).toContainText(`戦型「${NAME}」も消します`);
  await page.getByTestId('book-delete-all-ok').click();

  await expect(page).toHaveURL(/#\/$/);
  await expect(page.getByTestId('home-message')).toContainText(`（研究手順 4 本と戦型「${NAME}」）`);
  await expect(page.getByTestId('studies-empty')).toBeVisible();
  // 開き直しても、もう自動では入れない
  await page.reload();
  await expect(page.getByTestId('studies-empty')).toBeVisible();
  await expect(page.getByTestId('study-count')).toHaveText('研究手順 0 本');
  // ボタンで入れ直せる
  await page.getByTestId('sample-put').click();
  await expect(page.getByTestId('study-count')).toHaveText('研究手順 4 本');
});

test('ホームを開いた時点でサンプルが入り（「0本」と出ない）、一言は定跡帳のタブを開いたときに 1 回だけ出る', async ({ page }) => {
  await page.goto('./');
  await expect(page.getByTestId('top-screen')).toBeVisible();
  await expect(page.getByTestId('top-learned-count')).toContainText('4', { timeout: 30_000 });
  await expect(page.getByTestId('top-books')).toContainText('研究 4本');
  await page.getByTestId('top-books').click();
  await expect(page.getByTestId('study-count')).toHaveText('研究手順 4 本');
  await expect(page.getByTestId('home-message')).toContainText(`サンプルの研究手順 4 本を「${NAME}」に入れました`);
  // 開き直しても、一言はもう出ない
  await page.reload();
  await expect(page.getByTestId('study-count')).toHaveText('研究手順 4 本');
  await expect(page.getByTestId('home-message')).toHaveCount(0);
});
