// 段階25-2：取り込みの直後の［取り消す］で何を消すか（計算だけ。画面は src/app/ImportUndo.tsx）

import { OTHER_GROUP, STUDY_GROUP_PREFIX, studyGroupKey } from './organize';
import type { OpeningTemplate } from './templates';
import type { Study } from './types';

/** 1 回の KIF の取り込みで足したもの。端末には保存しない（定跡帳の一覧を離れるまで覚える） */
export interface ImportRecord {
  /** その取り込みで新しく足した研究手順の id */
  studyIds: readonly string[];
  /** その取り込みで一緒に作った戦型（前からあった戦型を使ったときは入れない） */
  templateId?: string;
}

/** 取り消すときに消すもの。戦型は、残る研究手順が記録していれば消さない */
export function planImportUndo(record: ImportRecord, studies: readonly Study[]): { remove: Study[]; dropTemplate: boolean } {
  const ids = new Set(record.studyIds);
  const remove = studies.filter((s) => ids.has(s.id));
  const dropTemplate = record.templateId !== undefined && !studies.some((s) => !ids.has(s.id) && s.templateId === record.templateId);
  return { remove, dropTemplate };
}

/**
 * 定跡帳ごと消す（持ち主の依頼 2026-12-06。サンプルや KIF で取り込んだ定跡帳を 1 回で消す）。
 * 消すのは、その定跡帳の研究手順の全部（pool）と、そのグループの自分で登録した戦型。
 * 戦型は、消した後もそのグループに研究手順が残る（反対の側の定跡帳など）なら消さない。同梱の戦型は消さない
 */
export function planBookDelete<T extends OpeningTemplate>(
  pool: readonly Study[],
  studies: readonly Study[],
  templates: readonly OpeningTemplate[],
  mine: readonly T[],
): { remove: Study[]; dropTemplates: T[] } {
  const ids = new Set(pool.map((s) => s.id));
  const groups = new Set(pool.map((s) => groupOf(s, templates)).filter((g): g is string => g !== null));
  const left = studies.filter((s) => !ids.has(s.id));
  const keep = new Set(left.map((s) => groupOf(s, templates)));
  const dropTemplates = mine.filter((t) => groups.has(t.group) && !keep.has(t.group));
  return { remove: [...pool], dropTemplates };
}

/** 研究手順が入るグループの名前（「その他」なら null） */
function groupOf(study: Study, templates: readonly OpeningTemplate[]): string | null {
  const key = studyGroupKey(study, templates);
  const group = key.slice(STUDY_GROUP_PREFIX.length, key.lastIndexOf('|'));
  return group === OTHER_GROUP ? null : group;
}
