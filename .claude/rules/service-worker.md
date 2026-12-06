---
paths:
  - "src/sw.ts"
  - "src/isolation.ts"
  - "vite.config.*"
---

# service worker

> CLAUDE.md から移した仕様（2026-11-24）。この機能の仕様を変えたら、このファイルを直す。
> 下のパスのファイルを読んだときだけ読み込まれる。

## service worker（`src/sw.ts`）
- すべての同一オリジンのレスポンスに COOP/COEP ヘッダを付け足す
- アプリ本体（Vite がハッシュ付きの名前を付けるファイル）：事前キャッシュ・キャッシュ優先
- **`index.html` などの HTML だけはネット優先**（`cache: 'no-cache'`）。GitHub Pages の 10 分キャッシュで古い版が出続けるのを防ぐ（「かんたん予定」で実際に起きた問題）
- エンジン（`engine/<ID>/...`）と評価関数（`eval/<名前>-<日付>/...`）：**キャッシュ優先**。URL にバージョンを含めて更新を管理する
- 保存分を探すときは **`ignoreVary: true`**。応答の `Vary` ヘッダ（Origin など）とページからの読み込みが食い違うと保存分が見つからず、オフラインで JS/CSS が読めなかった（段階2の Playwright で発見）
- オフラインでエンジンに聞くには、エンジン 3 つ（`.js`・`.worker.js`・`.wasm`）と評価関数 2 つが端末に必要。一度エンジンに聞けば保存される。設定の「エンジン」の「今すぐ保存する」でも保存できる

## LINE などアプリの中のブラウザ（`src/inAppBrowser.ts`。v0.76.2、持ち主の報告 2026-12-06）
- アプリ内ブラウザ（Android の WebView など）では cross-origin isolated になれず、エンジンが動かない。データも Chrome・Safari と別になる
- LINE で開かれたら（User-Agent に `Line/`）、起動の最初に URL へ `?openExternalBrowser=1` を付けて移り、LINE にいつものブラウザで開き直してもらう。印がもう付いていたら繰り返さない
- いつものブラウザで開いたら、URL に残った印は `history.replaceState` で消す
- それでもアプリ内ブラウザでエンジンが使えないときは、「⋮ などのメニューから『ブラウザで開く』」を案内する
