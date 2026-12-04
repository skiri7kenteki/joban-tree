// 次の一手の記録（v0.62.0）を端末の中（IndexedDB の nextMove。キーは記録の id）に保存する。データは端末の外へは送らない
// （持ち主が［Google ドライブで同期］を押したときだけ、ほかのデータと一緒に持ち主のドライブへ）。

import type { NextMoveRecord } from '../next-move/records';
import { NEXT_MOVE, done, finished, openDb } from './db';

/** 保存してある記録（答えの記録と外した印） */
export async function listNextMove(): Promise<NextMoveRecord[]> {
  const db = await openDb();
  return (await done(db.transaction(NEXT_MOVE).objectStore(NEXT_MOVE).getAll())) as NextMoveRecord[];
}

/** 保存する（答えの記録は新しい id で足す。外した印は同じ id に上書き） */
export async function putNextMove(rec: NextMoveRecord): Promise<void> {
  const db = await openDb();
  const tx = db.transaction(NEXT_MOVE, 'readwrite');
  tx.objectStore(NEXT_MOVE).put(structuredClone(rec));
  await finished(tx);
}
