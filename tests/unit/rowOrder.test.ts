import { describe, expect, it } from 'vitest';
import { applyRowOrder, dropIndex, mergeRowOrder, moveItem } from '../../src/tree/rowOrder';

const rows = (...keys: string[]) => keys.map((key) => ({ key }));
const keys = (xs: { key: string }[]) => xs.map((x) => x.key);

describe('定跡帳のタブの行の並び', () => {
  it('覚えた並びに合わせ、覚えていないもの（新しい定跡帳）はいちばん下に元の順で', () => {
    expect(keys(applyRowOrder(rows('a', 'b', 'c', 'd'), ['c', 'a']))).toEqual(['c', 'a', 'b', 'd']);
  });
  it('並びを覚えていなければ元のまま。今は無い key は気にしない', () => {
    expect(keys(applyRowOrder(rows('a', 'b'), []))).toEqual(['a', 'b']);
    expect(keys(applyRowOrder(rows('a', 'b'), ['x', 'b', 'a']))).toEqual(['b', 'a']);
  });
  it('動かす', () => {
    expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveItem(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
    expect(moveItem(['a', 'b'], 0, 9)).toEqual(['b', 'a']);
  });
  it('保存する並び：今出ている順のあとに、今は出ていない key を残す', () => {
    expect(mergeRowOrder(['b', 'a'], ['a', 'x', 'b'])).toEqual(['b', 'a', 'x']);
  });
  it('ドラッグの行き先：ほかの行の真ん中を越えたら入れ替わる', () => {
    const tops = [0, 60, 120, 180];
    const hs = [60, 60, 60, 60];
    expect(dropIndex(tops, hs, 0, 0)).toBe(0);
    expect(dropIndex(tops, hs, 0, 29)).toBe(0);
    expect(dropIndex(tops, hs, 0, 61)).toBe(1);
    expect(dropIndex(tops, hs, 0, 500)).toBe(3);
    expect(dropIndex(tops, hs, 3, -61)).toBe(2);
    expect(dropIndex(tops, hs, 3, -500)).toBe(0);
  });
});
