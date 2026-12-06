// 定跡帳の ⋯「この定跡帳を消す…」の確認の窓（持ち主の依頼 2026-12-06。何を消すかは src/tree/bulkDelete.ts の planBookDelete）。
// 研究手順を全部と、そのグループのために自分で登録した戦型を消して、定跡帳のタブへ戻る。元に戻せない（［選んで消す］と同じ）

import { useState } from 'preact/hooks';
import { Dialog } from '../components/Dialog';
import { deleteMyTemplate } from '../storage/templates';
import { planBookDelete } from '../tree/bulkDelete';
import type { Study } from '../tree/types';
import { go } from './router';
import { homeNotice, removeStudies, studiesNow } from './studies';
import { allTemplates, myTemplates, refreshMyTemplates } from './TemplateDialogs';

export function BookDeleteDialog({ label, pool, onClose }: { label: string; pool: readonly Study[]; onClose: () => void }) {
  const [plan] = useState(() => planBookDelete(pool, studiesNow(), allTemplates(), myTemplates.value ?? []));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function run() {
    if (busy) return;
    setBusy(true);
    try {
      // 消した記録は 1 本ずつ消すときと同じ（ほかの端末の同じ研究手順も、同期で消える）
      await removeStudies(plan.remove.map((s) => s.id));
    } catch (e) {
      setError(`消せませんでした（${e instanceof Error ? e.message : String(e)}）`);
      setBusy(false);
      return;
    }
    homeNotice.value = `定跡帳「${label}」を消しました（研究手順 ${plan.remove.length} 本${await dropTemplates()}）`;
    go('/');
  }

  /** 戦型を消して、一言の後ろの部分を返す。研究手順はもう消えているので、失敗しても止めない */
  async function dropTemplates(): Promise<string> {
    if (plan.dropTemplates.length === 0) return '';
    const names = plan.dropTemplates.map((t) => `「${t.name}」`).join('');
    try {
      for (const t of plan.dropTemplates) await deleteMyTemplate(t.id);
      await refreshMyTemplates();
      return `と戦型${names}`;
    } catch {
      return `。戦型${names}は消せませんでした。「戦型から選ぶ」の ⋯ から消せます`;
    }
  }

  return (
    <Dialog title="この定跡帳を消しますか？" onClose={onClose} testId="book-delete-all-dialog">
      <p data-testid="book-delete-all-text">
        定跡帳「{label}」の研究手順 {plan.remove.length} 本を消します。
        {plan.dropTemplates.length > 0 && `自分で登録した戦型${plan.dropTemplates.map((t) => `「${t.name}」`).join('')}も消します。`}
        元に戻せません。
      </p>
      {error && <p class="status-ng">{error}</p>}
      <div class="dialog-actions">
        <button type="button" class="btn btn-danger" data-testid="book-delete-all-ok" disabled={busy || plan.remove.length === 0} onClick={() => void run()}>
          消す
        </button>
        <button type="button" class="btn" onClick={onClose}>
          やめる
        </button>
      </div>
    </Dialog>
  );
}
