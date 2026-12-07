// scripts/icon/icon-source.webp（将棋ラボのロゴ。1600×1600、角の丸い紙の絵）から、ホーム画面用の PNG アイコンと
// タブのアイコン（public/icon.svg）を作る（手元で 1 回だけ実行し、できたファイルをリポジトリに入れる）。
// 使い方：node scripts/make-icons.mjs （Playwright の Chromium を使う。初回は npx playwright install chromium）
// v0.79.0：芽のアイコンから、持ち主が用意したロゴに替えた（持ち主の判断 2026-12-07）
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const publicDir = fileURLToPath(new URL('../public/', import.meta.url));
const source = readFileSync(fileURLToPath(new URL('./icon/icon-source.webp', import.meta.url)));
// 紙の色。元の絵の角の外（白）をこの色で塗り、端末が自分で角を丸めても白い角が出ないようにする。
// manifest の background_color と tests/unit/icons.test.ts の BACKGROUND も同じ色
const PAPER = [0xf8, 0xec, 0xd4];

// [ファイル名, 大きさ(px), 余白の割合]。maskable は端末が丸く切り抜くので、絵を小さめにする
const outputs = [
  ['icon-192.png', 192, 0],
  ['icon-512.png', 512, 0],
  ['apple-touch-icon.png', 180, 0],
  ['maskable-512.png', 512, 0.04],
  ['tab-icon.png', 96, 0],
];

// 手元に別の版の Chromium しか無いときは PW_CHROMIUM にその場所を入れる
const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
const page = await browser.newPage();
const dataUrl = `data:image/webp;base64,${source.toString('base64')}`;
for (const [name, size, pad] of outputs) {
  const base64 = await page.evaluate(
    async ({ dataUrl, size, pad, paper }) => {
      const img = new Image();
      img.src = dataUrl;
      await img.decode();
      // 1. 元の大きさの画布に描き、四隅から白い所を紙の色で塗る（角の丸の外側だけ）
      let canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      let ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const w = canvas.width;
      const h = canvas.height;
      const px = data.data;
      // 白っぽい（明るくて黄みが無い）所だけを外側とみなす
      const isOutside = (i) => px[i] > 238 && px[i + 1] > 238 && px[i] - px[i + 2] < 14;
      const seen = new Uint8Array(w * h);
      const stack = [0, w - 1, (h - 1) * w, h * w - 1];
      while (stack.length) {
        const p = stack.pop();
        if (seen[p] || !isOutside(p * 4)) continue;
        seen[p] = 1;
        px[p * 4] = paper[0];
        px[p * 4 + 1] = paper[1];
        px[p * 4 + 2] = paper[2];
        const x = p % w;
        const y = (p - x) / w;
        if (x > 0) stack.push(p - 1);
        if (x < w - 1) stack.push(p + 1);
        if (y > 0) stack.push(p - w);
        if (y < h - 1) stack.push(p + w);
      }
      ctx.putImageData(data, 0, 0);
      // 2. 半分ずつ縮めて、粗くならないようにする
      const inner = Math.round(size * (1 - pad * 2));
      while (canvas.width / 2 >= inner) {
        const half = document.createElement('canvas');
        half.width = canvas.width / 2;
        half.height = canvas.height / 2;
        const hc = half.getContext('2d');
        hc.imageSmoothingQuality = 'high';
        hc.drawImage(canvas, 0, 0, half.width, half.height);
        canvas = half;
      }
      // 3. 紙の色の地に、余白を取って置く
      const out = document.createElement('canvas');
      out.width = size;
      out.height = size;
      ctx = out.getContext('2d');
      ctx.fillStyle = `rgb(${paper.join(',')})`;
      ctx.fillRect(0, 0, size, size);
      ctx.imageSmoothingQuality = 'high';
      const off = Math.round((size - inner) / 2);
      ctx.drawImage(canvas, off, off, inner, inner);
      return out.toDataURL('image/png').split(',')[1];
    },
    { dataUrl, size, pad, paper: PAPER },
  );
  const png = Buffer.from(base64, 'base64');
  if (name === 'tab-icon.png') {
    // タブのアイコンは index.html が icon.svg を指しているので、小さい PNG を SVG に包む
    writeFileSync(
      `${publicDir}icon.svg`,
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><!-- 将棋ラボのロゴ（scripts/make-icons.mjs で作る） --><image width="96" height="96" href="data:image/png;base64,${base64}"/></svg>\n`,
    );
    console.log('作成: public/icon.svg');
  } else {
    writeFileSync(`${publicDir}${name}`, png);
    console.log(`作成: public/${name}`);
  }
}
await browser.close();
