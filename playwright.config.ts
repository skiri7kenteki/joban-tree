// 画面の通し確認（Playwright）。ビルド済みのファイルを vite preview で配信して確かめる。
// preview にはヘッダを付けていないので、公開版と同じく service worker 経由で isolated になるかも確かめられる。
import { defineConfig, devices } from '@playwright/test';
import { NO_SAMPLE } from './e2e/no-sample';

const PORT = 4173;

export default defineConfig({
  testDir: 'e2e',
  timeout: 180_000,
  retries: process.env.CI ? 1 : 0,
  // CI では失敗をアノテーション（GitHub の実行結果に出る注記）にも出す（ログを開かなくても、どのテストが落ちたか分かるように）
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}/joban-tree/`,
    // サンプルの研究手順を自動で入れない（e2e/no-sample.ts）
    storageState: NO_SAMPLE,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/joban-tree/`,
    reuseExistingServer: !process.env.CI,
  },
});
