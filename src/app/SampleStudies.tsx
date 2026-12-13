// サンプルの研究手順を入れる（持ち主の依頼 2026-12-06。中身は src/tree/sampleStudies.ts）。
//   - 研究手順が 1 本も無い端末には、ホームか定跡帳のタブを初めて開いたときに 1 回だけ自動で入れる（autoPutSample）。
//     ホームで入れたときの一言は取っておき、次に定跡帳のタブを開いたときに出す（takeSampleNote。持ち主の依頼 2026-12-13）
//     入れたか・もともと研究手順があったかを localStorage に覚え、次からは自動では入れない（消した後に何度も戻らないように）
//   - 研究手順が 0 本のときは、案内の下に［サンプルを入れる］も出す（消した後にもう一度入れたいとき）

import { useState } from 'preact/hooks';
import { deleteMyTemplate } from '../storage/templates';
import { SAMPLE_NAME, planSample } from '../tree/sampleStudies';
import type { Study } from '../tree/types';
import { saveStudies } from './studies';
import { allTemplates, refreshMyTemplates, saveMine } from './TemplateDialogs';

/** 自動で入れるかを決め終えた印（localStorage。値は '1'） */
export const SAMPLE_DONE_KEY = 'joban-tree.sample-offered';

/** サンプルを保存して、定跡帳のタブに出す一言を返す */
async function putSample(): Promise<string> {
  await refreshMyTemplates();
  const plan = await planSample(allTemplates(), Date.now());
  if (plan.newTemplate) await saveMine([plan.template]);
  try {
    await saveStudies(plan.studies);
  } catch (e) {
    // 研究手順を保存できなければ、今作った戦型も残さない（KIF の取り込みと同じ）
    if (plan.newTemplate) await deleteMyTemplate(plan.template.id).then(refreshMyTemplates).catch(() => undefined);
    throw e;
  }
  return `サンプルの研究手順 ${plan.studies.length} 本を「${SAMPLE_NAME}」に入れました。要らなければ、その定跡帳の ⋯ の「この定跡帳を消す」で消せます。戦型の名前は「戦型から選ぶ」の ⋯ で直せます。`;
}

let running: Promise<string | null> | null = null;

/** 自動で入れたときの、まだ定跡帳のタブに出していない一言（ホームで入れたときは、定跡帳のタブを開くまで残る） */
let pendingNote: string | null = null;

/** 自動で入れたときの一言を受け取る（1 回だけ。無ければ null） */
export function takeSampleNote(): string | null {
  const note = pendingNote;
  pendingNote = null;
  return note;
}

/** 決め終えたか（localStorage を読めない端末では「決め終えた」として、自動では入れない） */
function decided(): boolean {
  try {
    return localStorage.getItem(SAMPLE_DONE_KEY) !== null;
  } catch {
    return true;
  }
}

function markDecided(): void {
  try {
    localStorage.setItem(SAMPLE_DONE_KEY, '1');
  } catch {
    // 書けない端末では覚えない
  }
}

/**
 * 研究手順が 1 本も無く、まだ決めていない端末なら、サンプルを入れて一言を返す（入れなければ null）。一言は takeSampleNote でも受け取れる。
 * 研究手順があれば、入れずに「決めた」とだけ覚える。失敗したら覚えない（次に開いたときにやり直す）
 */
export function autoPutSample(studies: readonly Study[]): Promise<string | null> {
  if (decided()) return Promise.resolve(null);
  if (studies.length > 0) {
    markDecided();
    return Promise.resolve(null);
  }
  running ??= putSample()
    .then((message) => {
      markDecided();
      pendingNote = message;
      return message;
    })
    .catch(() => null)
    .finally(() => {
      running = null;
    });
  return running;
}

export function SampleButton({ onDone }: { onDone: (message: string) => void }) {
  const [busy, setBusy] = useState(false);

  async function put() {
    if (busy) return;
    setBusy(true);
    try {
      onDone(await putSample());
      markDecided();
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
