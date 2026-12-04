# 依頼の記録：次の一手に本番の 100 問を入れる（2026-12-04）

## 守ること
- 持ち主が「良い」と言うまで main に push・merge しない（PR #2 の merge もしない）。作業はブランチ `claude/project-thread-0k03xn`、push はそのブランチだけ
- 戻せる印のタグ `before-tsugi-itte`（`d1eee62`）。2026-12-04 に GitHub へ送った
- `%USERPROFILE%\tsugi-itte`・`%USERPROFILE%\floodgate-yokofu` は読むだけ。KIF・判定.csv・まとめ.md はリポジトリに写さない
- 出どころは `floodgate`・日付・何手目だけ。対局者の名前やファイル名は入れない
- ライブラリは足さない（tsshogi と Node だけ）
- GitHub Actions をこのブランチで手で動かさない（公開される）
- 全部のテストの前に `tasklist | findstr /i "yaneura nagisa"`

## 段階
1. 読んで変換の案を出して止まる（済み）
2. 変換の道具 `scripts/next-move-import.mjs`、見本 6 問と入れかえ、確かめのテスト、5 問ほど解いて画面を撮る、締め（version 0.63.0・ブランチへ push まで）
3. 持ち主が「main に入れて」と言ったときだけ。タグを確かめ、入れ方（GitHub の画面で持ち主が押すか、こちらで入れるか）を聞く。入れた後はテストと公開・画面下の版 0.63.0 を確かめる。戻すのは持ち主が言ってから

## 持ち主の判断 2026-12-04（「判定はまだしていない、おすすめで進めて」）
- 判定が × の問題は入れない。今は判定が空なので 100 問全部。付いたら道具を動かし直す
- 惜しい手は 2 位と 3 位の 2 つとも入れる（`miss` を配列にする）
- 答えの評価値は 60 秒の読みの 1 位
- 戦型は元の 9 つの名前のまま。振り飛車の名前・横歩取りのグループは成績に出さない
- ±30000 以上の評価値は画面で「勝勢」「敗勢」

## 変換（第 5 回の problems.json → アプリ）
`id` は局面から付け直す／`eval.sec60`→`answerEval`／`alternatives`（空なら入れない）→`alt`／`mainline`→`pv`（11 手まで）／
`nearMisses`→`miss`（`pv` は惜しい手＋`refutation`、9 手まで）／`kind`：sute→捨て駒・sute-check→王手の捨て駒・chuai→中合い・atari→当たりに置く／
`style`→`opening`／難易度は判定.csv か `difficulty` の 1・2・3→やさしい・ふつう・むずかしい／`last` は `work\候補.jsonl` の `lastMove`／`candidates`・`extra` は入れない

## 段階 3（持ち主の指示 2026-12-04「main に入れて」「(a) で」＝Claude が入れる）

### うまくいかなかったときの戻し方（持ち主が言ってから）
戻せる印はタグ `before-tsugi-itte`（`d1eee62`、v0.61.1）。ただし **タグの中身へそのまま戻さない**：
次の一手で端末の保存場所（IndexedDB）の版が 7 → 8 に上がったので、版 7 のアプリは更新済みの端末のデータを開けない。
force push（履歴の書きかえ）もしない。

1. `git switch main` → `git pull --rebase`
2. `git revert -m 1 --no-commit <PR #2 を入れた merge commit>`（打ち消す変更を作る）
3. `git checkout <同じ merge commit> -- src/storage/db.ts`（保存場所の版 8 は残す）
4. `package.json` の version を上げる（例 0.63.1）→ 型チェックとテスト
5. commit → `git pull --rebase=merges` → `git push origin main`（公開される）

この手順は実際には試していない。戻すときは、版 8 のデータがある端末で開けることをテストで確かめてから push する。
戻した版では次の一手の記録は画面に出ず、バックアップにも入らない（端末の中には残る）。

### 結果（2026-12-04）
main に入れて公開した（merge commit `13bd3a7`。GitHub のテストと公開は成功、公開ページで v0.63.0）。戻していない。続きの依頼は `next-move-flip.md`（v0.63.1）。
