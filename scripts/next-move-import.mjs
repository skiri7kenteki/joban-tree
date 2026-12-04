// 次の一手の問題を入れかえる道具（仕様は .claude/rules/next-move.md）。
//
//   node scripts/next-move-import.mjs <問題づくりのフォルダ（trial5）> [書き出し先]
//
// <フォルダ>\problems.json と 4 つの 判定.csv、work\候補.jsonl を読んで（読むだけ）、
// src/data/next-move/problems.json を書く。判定が × の問題は入れない。
// 問題の形の確かめと id はアプリと同じもの（src/next-move/problems.ts）を使う。
// 対局者の名前やファイル名は書き出さない（出どころは floodgate・日付・何手目だけ）。

import fs from 'node:fs';
import path from 'node:path';
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';

// アプリの TypeScript は import に拡張子を書かないので、.ts を足して探す
registerHooks({
  resolve(spec, context, next) {
    try {
      return next(spec, context);
    } catch (error) {
      if (!spec.startsWith('.')) throw error;
      return next(`${spec}.ts`, context);
    }
  },
});
const { MISS_PV_LIMIT, PV_LIMIT, problemIdOf, problemIssue } = await import('../src/next-move/problems.ts');

/** 種類：問題づくりの名前 → 判定.csv のフォルダと、アプリに出す名前 */
const KINDS = {
  sute: { folder: '1_捨て駒_王手でない', name: '捨て駒' },
  'sute-check': { folder: '2_捨て駒_王手', name: '王手の捨て駒' },
  chuai: { folder: '3_中合い', name: '中合い' },
  atari: { folder: '4_当たりに置く', name: '当たりに置く' },
};
const LEVELS = { 1: 'やさしい', 2: 'ふつう', 3: 'むずかしい' };
const GOOD = new Set(['', '○', '◯', '〇', '◎', '△', '▲']);
const BAD = new Set(['×', '✕', '✖', 'x', 'X']);

function fail(message) {
  console.error(`止めました：${message}（何も書きかえていません）`);
  process.exit(1);
}

/** 文字を読む。Excel で保存し直すと Shift_JIS になることがあるので、UTF-8 で読めなければそちらで読む */
function readText(file) {
  if (!fs.existsSync(file)) fail(`ファイルがありません：${file}`);
  const bytes = fs.readFileSync(file);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('shift_jis').decode(bytes);
  }
}

/** CSV を行と列に分ける（"" で囲んだ中のカンマと改行も読む） */
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      rows.push([...row, cell]);
      row = [];
      cell = '';
    } else if (c !== '\r') cell += c;
  }
  if (cell !== '' || row.length > 0) rows.push([...row, cell]);
  return rows;
}

/** 4 つの判定.csv：「種類:番号」→ { verdict, level, style } */
function readJudges(dir) {
  const judges = new Map();
  for (const [kind, { folder }] of Object.entries(KINDS)) {
    const [head, ...rows] = parseCsv(readText(path.join(dir, folder, '判定.csv')));
    const column = (name) => {
      const i = head.findIndex((h) => h.trim().startsWith(name));
      if (i < 0) fail(`${folder}\\判定.csv に「${name}」の列がありません`);
      return i;
    };
    const [no, style, verdict, level] = ['番号', '戦型', '判定', '難易度'].map(column);
    for (const r of rows) {
      if (!r[no]) continue;
      judges.set(`${kind}:${r[no].trim()}`, { style: r[style], verdict: (r[verdict] ?? '').trim(), level: (r[level] ?? '').normalize('NFKC').trim() });
    }
  }
  return judges;
}

/** 直前の手：problems.json に無いので、候補の記録（work\候補.jsonl）から同じ局面・手・日付・手数の行を探す */
function readLastMoves(dir) {
  const found = new Map();
  const file = path.join(dir, 'work', '候補.jsonl');
  if (!fs.existsSync(file)) return found;
  for (const line of readText(file).split('\n')) {
    if (!line.trim()) continue;
    const c = JSON.parse(line);
    if (c.lastMove) found.set(`${c.sfen}|${c.usi}|${c.date}|${c.ply}`, c.lastMove);
  }
  return found;
}

/** 問題 1 問をアプリの形にする */
function convert(p, judge, lastMoves) {
  const kind = KINDS[p.kind];
  const s = p.source;
  if (s?.site !== 'floodgate' || !/^\d{4}-\d{2}-\d{2}$/.test(s.date) || !Number.isInteger(s.ply)) fail(`${p.id} の出どころの形が違います`);
  const last = p.last ?? p.extra?.lastMove ?? lastMoves.get(`${p.sfen}|${p.answer}|${s.date}|${s.ply}`);
  const level = LEVELS[judge.level || p.difficulty];
  if ((judge.level || p.difficulty) && !level) fail(`${p.id} の難易度が 1・2・3 ではありません：${judge.level || p.difficulty}`);
  const pv = (p.mainline[0] === p.answer ? p.mainline : [p.answer, ...p.mainline]).slice(0, PV_LIMIT);
  const miss = (p.nearMisses ?? []).map((m) => ({ move: m.move, eval: m.value, pv: [m.move, ...m.refutation].slice(0, MISS_PV_LIMIT) }));
  return {
    id: problemIdOf(p.sfen),
    sfen: p.sfen,
    ...(last ? { last } : {}),
    answer: p.answer,
    ...(p.alternatives?.length ? { alt: p.alternatives } : {}),
    answerEval: p.eval.sec60,
    pv,
    ...(miss.length ? { miss } : {}),
    kind: kind.name,
    opening: p.style,
    ...(level ? { level } : {}),
    source: `floodgate ${s.date} ${s.ply}手目`,
  };
}

const [dir, out = fileURLToPath(new URL('../src/data/next-move/problems.json', import.meta.url))] = process.argv.slice(2);
if (!dir) fail('問題づくりのフォルダを指定してください。例：node scripts/next-move-import.mjs "%USERPROFILE%\\tsugi-itte\\trial5"');

const source = JSON.parse(readText(path.join(dir, 'problems.json')).replace(/^﻿/, ''));
const judges = readJudges(dir);
const lastMoves = readLastMoves(dir);
const problems = [];
const seen = new Set();
let rejected = 0;
let judged = 0;
for (const p of source.problems) {
  if (!KINDS[p.kind]) fail(`${p.id} の種類を知りません：${p.kind}`);
  const number = `Q${p.id.split('-').pop()}`;
  const judge = judges.get(`${p.kind}:${number}`);
  if (!judge) fail(`${p.id} の行（${number}）が判定.csv にありません`);
  if (judge.style !== p.style) fail(`${p.id} と判定.csv の ${number} の戦型が違います（番号がずれていないか確かめてください）`);
  if (!GOOD.has(judge.verdict) && !BAD.has(judge.verdict)) fail(`${p.id} の判定が ◯△× ではありません：${judge.verdict}`);
  if (judge.verdict) judged++;
  if (BAD.has(judge.verdict)) {
    rejected++;
    continue;
  }
  const q = convert(p, judge, lastMoves);
  const issue = problemIssue(q);
  if (issue) fail(`${p.id} がアプリの確かめを通りません（${issue}）`);
  if (seen.has(q.id)) fail(`${p.id} と同じ局面の問題がもう 1 つあります`);
  seen.add(q.id);
  problems.push(q);
}
if (problems.length === 0) fail('入れる問題がありません');

// 1 問を 1 行にする（差分で見やすく、ファイルも大きくしない）
fs.writeFileSync(out, `{\n"problems": [\n${problems.map((q) => JSON.stringify(q)).join(',\n')}\n]\n}\n`);

const countBy = (key) => problems.reduce((o, q) => ({ ...o, [q[key] ?? 'なし']: (o[q[key] ?? 'なし'] ?? 0) + 1 }), {});
console.log(`書きました：${out}`);
console.log(`入れた問題 ${problems.length}（元 ${source.problems.length}・× で外した ${rejected}・判定の付いた行 ${judged}）`);
console.log(`直前の手あり ${problems.filter((q) => q.last).length}`);
console.log('種類', countBy('kind'));
console.log('戦型', countBy('opening'));
console.log('難易度', countBy('level'));
