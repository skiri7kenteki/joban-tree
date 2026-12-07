// 定跡帳のタブの行の並び（持ち主の依頼と判断 2026-12-07「おすすめの通りで」）。
// 持ち主がドラッグで決めた順を key の並びとして覚え、それに合わせて行を並べる。
// 覚えた並びに無い key（新しくできた定跡帳）は、いちばん下に今までの順で出す。

/** 覚えた並び（order）に合わせて並べ直す。並びに無いものは下に、元の順のまま */
export function applyRowOrder<T extends { key: string }>(items: readonly T[], order: readonly string[]): T[] {
  const place = new Map<string, number>();
  order.forEach((k, i) => {
    if (!place.has(k)) place.set(k, i);
  });
  const known = items.filter((x) => place.has(x.key)).sort((a, b) => place.get(a.key)! - place.get(b.key)!);
  const rest = items.filter((x) => !place.has(x.key));
  return [...known, ...rest];
}

/** from 番目の要素を to 番目へ動かした新しい配列（範囲の外は端にそろえる） */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  const out = [...list];
  if (from < 0 || from >= out.length) return out;
  const [x] = out.splice(from, 1);
  const at = Math.max(0, Math.min(out.length, to));
  out.splice(at, 0, x);
  return out;
}

/**
 * 保存する並び：今出ている行の並び（shown）を先に、前に覚えていて今は出ていない key（研究手順が一時的に無い定跡帳など）を後ろに残す。
 * 後でまた出てきたとき、だいたい前の場所に戻るように
 */
export function mergeRowOrder(shown: readonly string[], old: readonly string[]): string[] {
  const seen = new Set(shown);
  return [...shown, ...old.filter((k) => !seen.has(k))];
}

/**
 * ドラッグ中の行の行き先：動かした行の真ん中（元の真ん中＋ dy）が、ほかの行の真ん中をいくつ越えたか。
 * tops・heights は行ごとの上端と高さ（ドラッグを始めたときの値）
 */
export function dropIndex(tops: readonly number[], heights: readonly number[], from: number, dy: number): number {
  const center = tops[from] + heights[from] / 2 + dy;
  let to = from;
  for (let i = from + 1; i < tops.length; i++) if (center > tops[i] + heights[i] / 2) to = i;
  for (let i = from - 1; i >= 0; i--) if (center < tops[i] + heights[i] / 2) to = i;
  return to;
}
