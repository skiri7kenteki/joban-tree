// 次の一手の問題（v0.62.0〜。持ち主と決めたこと 2026-12-03。仕様は .claude/rules/next-move.md）。
// 問題はアプリに同梱する（src/data/next-move/problems.json）。次の一手のタブを開いたときだけ読む（動的 import で別のかたまり）。
// ここは問題の形・確かめ方・問題の id・手順を盤でたどるための局面の並びを作るだけ（画面は src/app/NextMove*.tsx）。

import { formatMove, parseUSIMove, reverseColor, Square } from 'tsshogi';
import { applyUsiMove, moveText, positionOf, sfenKey } from '../shogi/position';
import { isUsiMove } from '../tree/candidates';

/** 惜しい手（咎め方つき） */
export interface ProblemMiss {
  /** 惜しい手（USI） */
  move: string;
  /** 惜しい手の評価値（手番の側から見た値。センチポーン） */
  eval: number;
  /** 咎め方の読み筋（惜しい手を含めて 9 手まで） */
  pv: string[];
}

/** 次の一手の問題 1 問 */
export interface Problem {
  /** 局面（盤・持ち駒・手番）から決まる id（problemIdOf） */
  id: string;
  /** 問題の局面 */
  sfen: string;
  /** 直前の手（USI。盤の最終手の色と「同」の字に使う。無い問題もある） */
  last?: string;
  /** 正解（USI） */
  answer: string;
  /** 別解（これを指しても正解） */
  alt?: string[];
  /** 正解の評価値（手番の側から見た値） */
  answerEval: number;
  /** 正解の後の本線（正解を含めて 11 手まで） */
  pv: string[];
  /** 惜しい手（読みで 2 位・3 位の手。無い問題もある） */
  miss?: ProblemMiss[];
  /** 種類（捨て駒・王手の捨て駒・中合い・当たりに置く など。文字のまま出す） */
  kind: string;
  /** 戦型の名前（文字のまま出す） */
  opening: string;
  /** 難易度（やさしい／ふつう／むずかしい。無い問題もある） */
  level?: string;
  /** 出どころ（画面には出さない） */
  source?: string;
}

/** 本線の手数の上限（正解を含む） */
export const PV_LIMIT = 11;
/** 咎め方の手数の上限（惜しい手を含む） */
export const MISS_PV_LIMIT = 9;

/** 文字列から短い印（同じ文字なら、どの端末でも同じ） */
function hash32(text: string, seed: number): string {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36).padStart(7, '0');
}

/** 問題の id：局面（盤・持ち駒・手番。手数は入れない）から決める。同じ局面なら同じ id */
export function problemIdOf(sfen: string): string {
  const key = sfenKey(sfen);
  return `p-${hash32(key, 2166136261)}${hash32(key, 0x9747b28c)}`;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isText = (v: unknown, max = 40): v is string => isString(v) && v.trim() !== '' && v.length <= max;

/** 手順が、その局面から最後まで指せるか */
function playable(sfen: string, moves: readonly string[]): boolean {
  let at = sfen;
  for (const m of moves) {
    if (!isUsiMove(m)) return false;
    const next = applyUsiMove(at, m);
    if (!next) return false;
    at = next.sfen;
  }
  return true;
}

/**
 * 問題 1 問の形を確かめる。おかしければ理由（読み込んだときに、おかしい問題は出さずに飛ばす）。
 * 確かめること：SFEN が読める・正解と別解と惜しい手が合法手・本線と咎め方が最後まで指せる・id が局面と合う
 */
export function problemIssue(raw: unknown): string | null {
  if (!isObject(raw)) return '形';
  if (!isString(raw.sfen) || !readable(raw.sfen)) return '局面';
  if (!isString(raw.id) || raw.id !== problemIdOf(raw.sfen)) return 'id';
  if (raw.last !== undefined && (!isString(raw.last) || !isUsiMove(raw.last))) return '直前の手';
  if (!isString(raw.answer) || !playable(raw.sfen, [raw.answer])) return '正解';
  if (raw.alt !== undefined && (!Array.isArray(raw.alt) || !raw.alt.every((m) => isString(m) && m !== raw.answer && playable(raw.sfen as string, [m])))) return '別解';
  if (!isNumber(raw.answerEval)) return '正解の評価値';
  if (!Array.isArray(raw.pv) || raw.pv.length === 0 || raw.pv.length > PV_LIMIT || raw.pv[0] !== raw.answer || !raw.pv.every(isString) || !playable(raw.sfen, raw.pv)) return '本線';
  if (raw.miss !== undefined) {
    if (!Array.isArray(raw.miss) || raw.miss.length === 0) return '惜しい手';
    const moves = new Set<string>();
    for (const m of raw.miss as unknown[]) {
      if (!isObject(m) || !isString(m.move) || !isNumber(m.eval) || !Array.isArray(m.pv) || !m.pv.every(isString)) return '惜しい手';
      if (m.move === raw.answer || (raw.alt as string[] | undefined)?.includes(m.move) || moves.has(m.move)) return '惜しい手';
      if (m.pv.length === 0 || m.pv.length > MISS_PV_LIMIT || m.pv[0] !== m.move || !playable(raw.sfen, m.pv as string[])) return '咎め方';
      moves.add(m.move);
    }
  }
  if (!isText(raw.kind)) return '種類';
  if (!isText(raw.opening)) return '戦型';
  if (raw.level !== undefined && !isText(raw.level)) return '難易度';
  if (raw.source !== undefined && (!isString(raw.source) || raw.source.length > 200)) return '出どころ';
  return null;
}

/** SFEN として読める局面か（tsshogi が読めるか） */
function readable(sfen: string): boolean {
  return sfen.trim().split(/\s+/).length >= 3 && positionOf(sfen) !== null;
}

/** 問題の一覧を確かめる：おかしい問題と、同じ id の 2 問目は飛ばす */
export function checkProblems(raw: unknown): { problems: Problem[]; skipped: number } {
  const list = Array.isArray(raw) ? raw : isObject(raw) && Array.isArray(raw.problems) ? raw.problems : [];
  const seen = new Set<string>();
  const problems: Problem[] = [];
  let skipped = 0;
  for (const p of list as unknown[]) {
    if (problemIssue(p) !== null || seen.has((p as Problem).id)) {
      skipped++;
      continue;
    }
    seen.add((p as Problem).id);
    problems.push(p as Problem);
  }
  return { problems, skipped };
}

/** 同梱の問題を読む（動的 import。次の一手のタブを開いたときだけ） */
export async function loadBundledProblems(): Promise<{ problems: Problem[]; skipped: number; sample: boolean }> {
  const mod = await import('../data/next-move/problems.json');
  const file = (mod.default ?? mod) as unknown;
  const sample = isObject(file) && file.sample === true;
  return { ...checkProblems(file), sample };
}

/** 指した手の判定 */
export type Verdict = 'correct' | 'miss' | 'wrong';

export function judgeMove(p: Problem, usi: string): Verdict {
  if (usi === p.answer || p.alt?.includes(usi)) return 'correct';
  if (missOf(p, usi)) return 'miss';
  return 'wrong';
}

/** 指した手が惜しい手なら、その惜しい手（咎め方つき） */
export function missOf(p: Problem, usi: string | undefined): ProblemMiss | undefined {
  return p.miss?.find((m) => m.move === usi);
}

/** 手の比べの 1 行（答えの画面） */
export interface CompareRow {
  /** 手（USI） */
  move: string;
  /** 評価値（ほかの手・別解の行には無い） */
  eval?: number;
  /** answer＝正解、miss＝惜しい手、mine＝そのどちらでもない自分の手（ほかの手・別解） */
  kind: 'answer' | 'miss' | 'mine';
  /** 自分の指した手 */
  mine: boolean;
  /** 押したときにたどる手順：'main'＝本線、数字＝miss の何番目の咎め方。無い行は押せない */
  line?: 'main' | number;
}

/**
 * 手の比べ：正解と惜しい手を評価値の高い順に。指した手がそのどれでもないときは、いちばん下に自分の手の行を足す。
 * @param myMove 指した手（答えを見たときは無し）
 */
export function compareOf(p: Problem, myMove?: string): CompareRow[] {
  const row = (move: string, value: number, kind: 'answer' | 'miss', line: 'main' | number): CompareRow => ({ move, eval: value, kind, mine: move === myMove, line });
  const rows = [row(p.answer, p.answerEval, 'answer', 'main'), ...(p.miss ?? []).map((m, i) => row(m.move, m.eval, 'miss', i))];
  rows.sort((a, b) => b.eval! - a.eval!);
  if (myMove && !rows.some((r) => r.mine)) rows.push({ move: myMove, kind: 'mine', mine: true });
  return rows;
}

/** 正解が 2 番目（惜しい手のいちばん良いもの）より良い分。惜しい手が無い・勝勢や敗勢が絡む・差が正でないときは null */
export function gapOf(p: Problem): number | null {
  if (!p.miss?.length) return null;
  const second = Math.max(...p.miss.map((m) => m.eval));
  if (Math.abs(p.answerEval) >= DECIDED_EVAL || Math.abs(second) >= DECIDED_EVAL) return null;
  const gap = Math.round(p.answerEval - second);
  return gap > 0 ? gap : null;
}

/**
 * 直前の手の文字（「△５五角」）。持っているのは指した後の局面なので、指す前の局面に戻してから文字にする。
 * 取られた駒は分からないが、文字には要らない。戻せないときは null
 */
export function lastMoveText(sfen: string, usi: string): string | null {
  const position = positionOf(sfen);
  const last = parseUSIMove(usi);
  if (!position || !last) return null;
  const mover = reverseColor(position.color);
  const piece = position.board.at(last.to);
  if (!piece || piece.color !== mover) return null;
  position.board.remove(last.to);
  if (last.from instanceof Square) {
    if (position.board.at(last.from)) return null;
    position.board.set(last.from, last.promote ? piece.unpromoted() : piece);
  } else {
    position.hand(mover).add(last.from, 1);
  }
  position.setColor(mover);
  const move = position.createMoveByUSI(usi);
  return move ? formatMove(position, move, { compatible: true }) : null;
}

/** 盤でたどる手順：sfens[0] がはじめの局面、sfens[i] は i 手指した後。texts[i-1] が i 手目の文字 */
export interface Line {
  moves: string[];
  sfens: string[];
  texts: string[];
}

/** 局面から手順をたどる（指せない手があればその手前まで） */
export function lineOf(sfen: string, moves: readonly string[], prev?: string): Line {
  const line: Line = { moves: [], sfens: [sfen], texts: [] };
  for (const m of moves) {
    const at = line.sfens[line.sfens.length - 1];
    const next = applyUsiMove(at, m);
    if (!next) break;
    line.texts.push(moveText(at, m, line.moves[line.moves.length - 1] ?? prev));
    line.moves.push(m);
    line.sfens.push(next.sfen);
  }
  return line;
}

/** これ以上の評価値は詰みを見たほどの大きな値なので、数字でなく言葉で出す */
export const DECIDED_EVAL = 30000;

/** 評価値の文字（自分から見た値。＋／− を付ける。極端に大きい値は勝勢・敗勢） */
export function evalLabel(value: number): string {
  if (value >= DECIDED_EVAL) return '勝勢';
  if (value <= -DECIDED_EVAL) return '敗勢';
  if (value === 0) return '±0';
  return `${value > 0 ? '+' : '−'}${Math.abs(Math.round(value))}`;
}
