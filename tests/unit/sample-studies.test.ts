// サンプルの研究手順（src/tree/sampleStudies.ts）と、定跡帳ごと消す計算（src/tree/bulkDelete.ts の planBookDelete）
import { describe, expect, it } from 'vitest';
import { planSample, SAMPLE_TEMPLATE_ID, sampleTemplate } from '../../src/tree/sampleStudies';
import { planBookDelete } from '../../src/tree/bulkDelete';
import { bookPool, groupStudies } from '../../src/tree/organize';
import { BUNDLED_TEMPLATES } from '../../src/tree/templates';
import { startsWith } from '../../src/tree/studies';

describe('サンプルの研究手順', () => {
  it('同梱の KIF から、先手番の 4 本を「角換わり後手右玉（サンプル）」の定跡帳に入れる', async () => {
    const plan = await planSample(BUNDLED_TEMPLATES, 1000);
    expect(plan.newTemplate).toBe(true);
    expect(plan.template.id).toBe(SAMPLE_TEMPLATE_ID);
    expect(plan.studies).toHaveLength(4);
    for (const s of plan.studies) {
      expect(s.mySide).toBe('black');
      expect(s.templateId).toBe(SAMPLE_TEMPLATE_ID);
      expect(startsWith(s.moves, plan.template.moves)).toBe(true);
      expect(s.name.length).toBeGreaterThan(0);
    }
    const groups = groupStudies(plan.studies, [...BUNDLED_TEMPLATES, plan.template]);
    expect(groups.map((g) => g.label)).toEqual(['角換わり後手右玉（サンプル）（先手番）']);
  });

  it('同じ手順の戦型がすでにあれば、それを使って新しく作らない', async () => {
    const mine = { ...sampleTemplate(), id: 'my-x', name: '自分の右玉' };
    const plan = await planSample([...BUNDLED_TEMPLATES, mine], 1000);
    expect(plan.newTemplate).toBe(false);
    expect(plan.studies.every((s) => s.templateId === 'my-x')).toBe(true);
  });
});

describe('定跡帳ごと消す', () => {
  it('研究手順を全部と、そのグループの自分で登録した戦型を消す（同梱の戦型は消さない）', async () => {
    const plan = await planSample(BUNDLED_TEMPLATES, 1000);
    const templates = [...BUNDLED_TEMPLATES, plan.template];
    const key = 'study:角換わり後手右玉（サンプル）|black';
    const pool = bookPool(key, plan.studies, templates);
    const del = planBookDelete(pool, plan.studies, templates, [plan.template]);
    expect(del.remove).toHaveLength(4);
    expect(del.dropTemplates.map((t) => t.id)).toEqual([SAMPLE_TEMPLATE_ID]);
  });

  it('反対の側の研究手順がそのグループに残るなら、戦型は消さない', async () => {
    const plan = await planSample(BUNDLED_TEMPLATES, 1000);
    const templates = [...BUNDLED_TEMPLATES, plan.template];
    const other = { ...plan.studies[0], id: 's-white', mySide: 'white' as const, templateId: undefined };
    const all = [...plan.studies, other];
    const pool = bookPool('study:角換わり後手右玉（サンプル）|black', all, templates);
    const del = planBookDelete(pool, all, templates, [plan.template]);
    expect(del.remove).toHaveLength(4);
    expect(del.dropTemplates).toEqual([]);
  });
});
