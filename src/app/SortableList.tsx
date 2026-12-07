// 指で並び替えられる一覧（定跡帳のタブの行。持ち主の依頼と判断 2026-12-07「おすすめの通りで」）。
//   - 行の右端の ≡（つまみ）を押さえたまま上下に動かすと、行が付いてきて、離した所に入る
//   - 行のほかの所は今まで通り（押すと開く）。つまみは touch-action: none なので、つまみの上ではスクロールしない
//   - 指を画面の上下の端に持っていくと、一覧がスクロールする
//   - キーボード：つまみにフォーカスして ↑・↓ で 1 つずつ動かす
// ライブラリは使わず、Pointer Events（マウス・指・ペンをまとめて扱うブラウザの仕組み）で書く。

import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { applyRowOrder, dropIndex, moveItem } from '../tree/rowOrder';

/** ドラッグ中の様子（画面を描き直すのは、行き先（to）が変わったときだけ） */
interface Drag {
  from: number;
  to: number;
  /** 持っている行の高さ（間の行をずらす量） */
  height: number;
}

/** ドラッグの途中の値。指が動くたびに描き直すと重い（カクカクする）ので、ここに置いて 1 コマに 1 回だけ使う */
interface Live {
  from: number;
  to: number;
  startY: number;
  startScroll: number;
  clientY: number;
  box: HTMLElement;
  row: HTMLElement;
  tops: number[];
  heights: number[];
  raf: number;
}

/** 離した後、行が行き先へ滑って収まるまでの時間（ms） */
const SETTLE_MS = 150;

/** 端からこの距離（px）に指が入ったらスクロールする */
const EDGE = 56;
/** 1 回（1 コマ）でスクロールする最大の量（px） */
const SCROLL_STEP = 12;

/** スクロールする入れ物（無ければページ全体） */
function scrollParent(el: HTMLElement | null): HTMLElement {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY;
    if ((o === 'auto' || o === 'scroll') && p.scrollHeight > p.clientHeight) return p;
  }
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** 入れ物の見えている範囲（ページ全体なら画面） */
function viewRect(box: HTMLElement): { top: number; bottom: number } {
  if (box === document.scrollingElement || box === document.documentElement) return { top: 0, bottom: window.innerHeight };
  const r = box.getBoundingClientRect();
  return { top: r.top, bottom: r.bottom };
}

export function SortableList<T extends { key: string }>({
  items,
  order,
  label,
  renderItem,
  onMove,
  testId,
  rowTestId,
}: {
  /** 行（並びは order に合わせる） */
  items: readonly T[];
  /** 覚えた並び（key の並び）。読むのはこの一覧だけなので、並びが変わっても画面全体は描き直さない */
  order: { readonly value: readonly string[] };
  /** つまみの読み上げに使う名前 */
  label: (item: T) => string;
  /** 行（li）の中身。handle（≡ のつまみ）をどこかに置く */
  renderItem: (item: T, handle: ComponentChildren) => ComponentChildren;
  /** 並びが変わったとき：新しい順の key */
  onMove: (keys: string[]) => void;
  testId?: string;
  /** 行（li）の data-testid */
  rowTestId?: string;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  // 今の並び（覚えていない key はいちばん下）
  const shown = applyRowOrder(items, order.value);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  /** 離した後、行が収まるまでの間（次のドラッグを受けない） */
  const settling = useRef(false);
  const live = useRef<Live | null>(null);

  // 画面を離れるときは 1 コマごとの動きを止める
  useEffect(() => () => stopFrames(), []);

  function stopFrames() {
    if (live.current?.raf) cancelAnimationFrame(live.current.raf);
  }

  /**
   * 1 コマに 1 回：端ならスクロールし、持っている行を指の位置へ動かす（画面の描き直しをせず、行の style を直接変える）。
   * 行き先が変わったときだけ描き直して、間の行をずらす
   */
  function frame() {
    const l = live.current;
    if (!l) return;
    const v = viewRect(l.box);
    let step = 0;
    if (l.clientY < v.top + EDGE) step = -Math.ceil(((v.top + EDGE - l.clientY) / EDGE) * SCROLL_STEP);
    else if (l.clientY > v.bottom - EDGE) step = Math.ceil(((l.clientY - (v.bottom - EDGE)) / EDGE) * SCROLL_STEP);
    if (step !== 0) l.box.scrollTop += step;
    const dy = l.clientY - l.startY + (l.box.scrollTop - l.startScroll);
    l.row.style.transform = `translate3d(0, ${dy}px, 0)`;
    const to = dropIndex(l.tops, l.heights, l.from, dy);
    if (to !== l.to) {
      l.to = to;
      setDrag({ from: l.from, to, height: l.heights[l.from] });
    }
    l.raf = requestAnimationFrame(frame);
  }

  function onDown(e: PointerEvent, index: number) {
    if (e.button !== 0 || !listRef.current || live.current || settling.current) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const rows = Array.from(listRef.current.children) as HTMLElement[];
    const tops = rows.map((r) => r.offsetTop);
    const heights = rows.map((r) => r.offsetHeight);
    const box = scrollParent(listRef.current);
    live.current = {
      from: index,
      to: index,
      startY: e.clientY,
      startScroll: box.scrollTop,
      clientY: e.clientY,
      box,
      row: rows[index],
      tops,
      heights,
      raf: 0,
    };
    setDrag({ from: index, to: index, height: heights[index] });
    live.current.raf = requestAnimationFrame(frame);
  }

  /** 指が動いた：位置を覚えるだけ（動かすのは次のコマ） */
  function onMovePointer(e: PointerEvent) {
    if (live.current) live.current.clientY = e.clientY;
  }

  /** 指を離した：離した所に入れる。cancel（電話が来た・ブラウザが指を奪ったなど）のときは元のまま */
  function onUp(cancel = false) {
    const l = live.current;
    if (!l) return;
    stopFrames();
    live.current = null;
    const dy = l.clientY - l.startY + (l.box.scrollTop - l.startScroll);
    const to = cancel ? l.from : dropIndex(l.tops, l.heights, l.from, dy);
    // 持っている行を行き先の場所まで滑らせてから、並びを決める（途中の位置で止まって見えないように）
    const target = to < l.from ? l.tops[to] - l.tops[l.from] : to > l.from ? l.tops[to] + l.heights[to] - (l.tops[l.from] + l.heights[l.from]) : 0;
    settling.current = true;
    l.row.style.transition = `transform ${SETTLE_MS}ms ease`;
    l.row.style.transform = `translate3d(0, ${target}px, 0)`;
    setDrag({ from: l.from, to, height: l.heights[l.from] });
    window.setTimeout(() => {
      settling.current = false;
      l.row.style.transition = '';
      l.row.style.transform = '';
      setDrag(null);
      if (to !== l.from) onMove(moveItem(shownRef.current, l.from, to).map((x) => x.key));
    }, SETTLE_MS);
  }

  function onKey(e: KeyboardEvent, index: number) {
    const to = e.key === 'ArrowUp' ? index - 1 : e.key === 'ArrowDown' ? index + 1 : null;
    if (to === null || to < 0 || to >= shownRef.current.length || live.current || settling.current) return;
    e.preventDefault();
    onMove(moveItem(shownRef.current, index, to).map((x) => x.key));
    // 動かした後も同じ行のつまみにフォーカスを残す
    requestAnimationFrame(() => {
      const h = listRef.current?.children[to]?.querySelector<HTMLElement>('.sort-handle');
      h?.focus();
    });
  }

  /** 間の行のずらし方：持っている行の行き先までの行を 1 行ぶん詰める（持っている行は frame で直接動かす） */
  function shift(i: number): string | undefined {
    if (!drag || i === drag.from) return undefined;
    const { from, to, height } = drag;
    if (from < to && i > from && i <= to) return `translate3d(0, ${-height}px, 0)`;
    if (to < from && i >= to && i < from) return `translate3d(0, ${height}px, 0)`;
    return undefined;
  }

  /** 行の右端の ≡（つまみ） */
  function handleOf(item: T) {
    // 押したときの位置は、その時の並びから探す（行の中身は並びが変わっても作り直さないため）
    const at = () => shownRef.current.findIndex((x) => x.key === item.key);
    return (
      <button
        type="button"
        class="sort-handle"
        aria-label={`${label(item)} を並び替える（↑↓で動かす）`}
        data-testid="sort-handle"
        onPointerDown={(e) => onDown(e, at())}
        onPointerMove={onMovePointer}
        onPointerUp={() => onUp()}
        onPointerCancel={() => onUp(true)}
        onKeyDown={(e) => onKey(e, at())}
      >
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
          <path d="M4 6h12M4 10h12M4 14h12" />
        </svg>
      </button>
    );
  }

  // 行の中身はドラッグ中にも並びが変わったときにも作り直さない（行ごとの集計が重いため）。items が変わったときだけ作る
  const contents = useMemo(() => new Map(items.map((item) => [item.key, renderItem(item, handleOf(item))])), [items]);

  return (
    <ul ref={listRef} class={`tree-list sortable-list${drag ? ' is-sorting' : ''}`} data-testid={testId}>
      {shown.map((item, i) => {
        const t = shift(i);
        return (
          <li
            key={item.key}
            class={`tree-row sortable-item${drag?.from === i ? ' is-dragging' : ''}`}
            style={t ? { transform: t } : undefined}
            data-testid={rowTestId}
            data-key={item.key}
          >
            {contents.get(item.key)}
          </li>
        );
      })}
    </ul>
  );
}
