// 次の一手の問題を入れかえる道具（scripts/next-move-import.mjs）：作り物のフォルダで、× を外す・難易度・書き出す中身・フォルダを 2 つつなぐことを確かめる
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { checkProblems } from '../../src/next-move/problems';
import samples from './next-move-samples.json';

const SCRIPT = fileURLToPath(new URL('../../scripts/next-move-import.mjs', import.meta.url));
const dir = mkdtempSync(join(tmpdir(), 'nm-import-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const source = samples.problems.slice(0, 2).map((s, i) => ({
  id: `t5-sute-0${i + 1}`,
  sfen: s.sfen,
  answer: s.answer,
  alternatives: [],
  mainline: s.pv,
  eval: { sec15: 1, sec60: 100 + i, sec30: 2 },
  nearMisses: [{ move: s.miss![0].move, value: -500, refutation: s.miss![0].pv.slice(1) }],
  candidates: [],
  kind: 'sute',
  style: s.opening,
  difficulty: null,
  source: { site: 'floodgate', date: '2026-01-02', ply: 30 + i },
}));

function run(rows: string[]): string {
  const folders = ['1_捨て駒_王手でない', '2_捨て駒_王手', '3_中合い', '4_当たりに置く'];
  writeFileSync(join(dir, 'problems.json'), JSON.stringify({ problems: source }));
  folders.forEach((f, i) => {
    mkdirSync(join(dir, f), { recursive: true });
    writeFileSync(join(dir, f, '判定.csv'), `﻿番号,種類,戦型,判定（◯△×）,難易度,ひとこと\r\n${i === 0 ? rows.join('\r\n') : ''}\r\n`);
  });
  const out = join(dir, 'out.json');
  execFileSync(process.execPath, [SCRIPT, dir, out], { stdio: 'pipe' });
  return readFileSync(out, 'utf8');
}

/** 作り物の問題づくりのフォルダを 1 つ作る（判定.csv は判定なし） */
function makeFolder(name: string, list: typeof source): string {
  const d = join(dir, name);
  const folders = ['1_捨て駒_王手でない', '2_捨て駒_王手', '3_中合い', '4_当たりに置く'];
  mkdirSync(d, { recursive: true });
  writeFileSync(join(d, 'problems.json'), JSON.stringify({ problems: list }));
  folders.forEach((f, i) => {
    mkdirSync(join(d, f), { recursive: true });
    const rows = i === 0 ? list.map((p) => `Q${p.id.split('-').pop()},捨て駒,${p.style},,,`) : [];
    writeFileSync(join(d, f, '判定.csv'), `﻿番号,種類,戦型,判定（◯△×）,難易度,ひとこと\r\n${rows.join('\r\n')}\r\n`);
  });
  return d;
}

describe('問題を入れかえる道具', () => {
  it('× の問題は入れず、難易度と評価値（60 秒）を写す。書き出しはアプリの確かめを通る', () => {
    const text = run([`Q01,捨て駒,${source[0].style},×,,`, `Q02,捨て駒,${source[1].style},◯,３,"良い, 手"`]);
    const r = checkProblems(JSON.parse(text));
    expect(r.skipped).toBe(0);
    expect(r.problems).toHaveLength(1);
    expect(r.problems[0]).toMatchObject({ kind: '捨て駒', level: 'むずかしい', answerEval: 101, source: 'floodgate 2026-01-02 31手目' });
  });

  it('番号の行の戦型が合わないときは止まる', () => {
    expect(() => run(['Q01,捨て駒,矢倉ではない,,,', `Q02,捨て駒,${source[1].style},,,`])).toThrow();
  });

  it('フォルダを 2 つ渡すと、つないで 1 つのファイルに書く（--out で書き出し先）', () => {
    const a = makeFolder('t5', [source[0]]);
    const b = makeFolder('t6', [{ ...source[1], id: 't6-sute-01' }]);
    const out = join(dir, 'both.json');
    execFileSync(process.execPath, [SCRIPT, a, b, '--out', out], { stdio: 'pipe' });
    const r = checkProblems(JSON.parse(readFileSync(out, 'utf8')));
    expect(r.skipped).toBe(0);
    expect(r.problems.map((q) => q.sfen)).toEqual([source[0].sfen, source[1].sfen]);
  });

  it('2 つのフォルダの間で同じ局面があったら、何も書かずに止めて、重なった問題を出す', () => {
    const a = makeFolder('c5', [source[0]]);
    const b = makeFolder('c6', [{ ...source[0], id: 't6-sute-01', source: { ...source[0].source, date: '2026-03-04' } }]);
    const out = join(dir, 'clash.json');
    let message = '';
    try {
      execFileSync(process.execPath, [SCRIPT, a, b, '--out', out], { stdio: 'pipe' });
    } catch (error) {
      message = String((error as { stderr: Buffer }).stderr);
    }
    expect(message).toContain('c5 t5-sute-01 と c6 t6-sute-01');
    expect(existsSync(out)).toBe(false);
  });
});
