// 研究手順がまだ 1 本も無いときに、定跡帳のタブに出す［サンプルを入れる］（持ち主の依頼と判断 2026-12-06「おすすめの通りで」）。
// 押したときだけ入れる（自動では入れない）。中身は src/tree/sampleStudies.ts

import { useState } from 'preact/hooks';
import { deleteMyTemplate } from '../storage/templates';
import { planSample } from '../tree/sampleStudies';
import { saveStudies } from './studies';
import { allTemplates, refreshMyTemplates, saveMine } from './TemplateDialogs';

export function SampleButton({ onDone }: { onDone: (message: string) => void }) {
  const [busy, setBusy] = useState(false);

  async function put() {
    if (busy) return;
    setBusy(true);
    try {
      const plan = await planSample(allTemplates(), Date.now());
      if (plan.newTemplate) await saveMine([plan.template]);
      try {
        await saveStudies(plan.studies);
      } catch (e) {
        // 研究手順を保存できなければ、今作った戦型も残さない（KIF の取り込みと同じ）
        if (plan.newTemplate) await deleteMyTemplate(plan.template.id).then(refreshMyTemplates).catch(() => undefined);
        throw e;
      }
      onDone(`サンプルの研究手順 ${plan.studies.length} 本を入れました。消すときは、その定跡帳の ⋯ の「この定跡帳を消す」から。`);
    } catch (e) {
      onDone(`サンプルを入れられませんでした（${e instanceof Error ? e.message : String(e)}）`);
    }
    setBusy(false);
  }

  return (
    <div class="btn-row">
      <button type="button" class="btn btn-wide" data-testid="sample-put" disabled={busy} onClick={() => void put()}>
        サンプルを入れる
      </button>
    </div>
  );
}
