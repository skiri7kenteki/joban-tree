// 初めて使う人のためのサンプルの研究手順（持ち主の依頼 2026-12-06）。
// 同梱の変化付き KIF（src/data/samples/）を、KIF の取り込みと同じ決まりで研究手順にする（計算だけ。画面は src/app/HomeScreen.tsx）。
//   - 戦型は「角換わり後手右玉（サンプル）」（先手番の研究。自分の側は先手、出発点は角交換の後の 11手目 ▲同銀）。同じ手順の戦型がすでにあれば、それを使う
//   - 研究手順が 1 本も無い端末には、初めて開いたときに 1 回だけ自動で入れる（持ち主の依頼 2026-12-06。画面は src/app/SampleStudies.tsx）
//   - 入れた後はふつうの研究手順と戦型（直す・消す・稽古）。消すのは定跡帳の ⋯「この定跡帳を消す」

import type { Side } from '../shogi/position';
import sampleKif from '../data/samples/kakugawari-migigyoku.kif?raw';
import { buildCandidates, candidatesToStudies, readKif } from './kifImport';
import { findSameMoves, type OpeningTemplate } from './templates';
import type { Study } from './types';

/** サンプルの戦型の名前（グループの名前も同じ。定跡帳のタブの行は「角換わり後手右玉（サンプル）（先手番）」）。名前は戦型の ⋯ で直せる */
export const SAMPLE_NAME = '角換わり後手右玉（サンプル）';
const SAMPLE_SIDE: Side = 'black';
/** 戦型の出発点：▲2六歩 △8四歩 ▲2五歩 △8五歩 ▲7六歩 △3二金 ▲7七角 △3四歩 ▲8八銀 △7七角成 ▲同銀（出発点で手番でない側＝先手） */
const SAMPLE_START = ['2g2f', '8c8d', '2f2e', '8d8e', '7g7f', '4a3b', '8h7g', '3c3d', '7i8h', '2b7g+', '8h7g'];
/** 同期で 2 つの端末から入れても同じ戦型になるよう、id は決めておく */
export const SAMPLE_TEMPLATE_ID = 'my-sample-kakugawari-migigyoku';

/** サンプルの戦型（まだ無ければ作るもの） */
export function sampleTemplate(): OpeningTemplate {
  return {
    id: SAMPLE_TEMPLATE_ID,
    name: SAMPLE_NAME,
    group: SAMPLE_NAME,
    mySide: SAMPLE_SIDE,
    moves: [...SAMPLE_START],
    note: '初めて使う人のためのサンプル。定跡帳の ⋯「この定跡帳を消す」で研究手順と一緒に消せます。',
    reviewed: true,
  };
}

export interface SamplePlan {
  studies: Study[];
  /** 研究手順が記録する戦型 */
  template: OpeningTemplate;
  /** 新しく保存する戦型か（同じ手順の戦型がすでにあれば false） */
  newTemplate: boolean;
}

/** サンプルを入れるときに保存するもの。templates は今ある戦型（同梱＋自分で登録） */
export async function planSample(templates: readonly OpeningTemplate[], now: number): Promise<SamplePlan> {
  const read = readKif(sampleKif);
  if (!read.ok) throw new Error(read.message);
  const same = findSameMoves(templates, SAMPLE_START);
  const template = same ?? sampleTemplate();
  const all = same ? [...templates] : [...templates, template];
  const candidates = await buildCandidates(read, all, []);
  const studies = candidatesToStudies(candidates, SAMPLE_SIDE, all, now, undefined, template);
  return { studies, template, newTemplate: !same };
}
