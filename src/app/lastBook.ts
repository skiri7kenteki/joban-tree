// ホームの「続きから」のために、最後に開いた定跡帳の局面を端末に覚える（ホームを作ったとき、v0.81.0）。
// 覚えるのは定跡帳の盤の URL（#/book/<key>/<研究手順の id>/<手数>）だけ。バックアップ・同期には入れない（端末ごとの小さな記録）

import { signal } from '@preact/signals';

const KEY = 'joban-tree.last-book';

export interface LastBook {
  /** 定跡帳の key（例：study:yokofu|white） */
  key: string;
  /** 研究手順の id */
  study: string;
  /** 手数 */
  ply: number;
}

function read(): LastBook | null {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<LastBook> | null;
    return v && typeof v.key === 'string' && typeof v.study === 'string' && typeof v.ply === 'number' ? { key: v.key, study: v.study, ply: v.ply } : null;
  } catch {
    return null;
  }
}

/** 最後に開いた定跡帳の局面（無ければ null） */
export const lastBook = signal<LastBook | null>(read());

/** 定跡帳の盤で研究手順の局面を見たら覚える */
export function rememberBook(key: string, study: string, ply: number): void {
  const now = lastBook.value;
  if (now && now.key === key && now.study === study && now.ply === ply) return;
  const v = { key, study, ply };
  lastBook.value = v;
  try {
    localStorage.setItem(KEY, JSON.stringify(v));
  } catch {
    // 保存できない端末（プライベートブラウズなど）は覚えないだけ
  }
}
