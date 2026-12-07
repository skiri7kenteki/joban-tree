// 指で並び替えられる一覧（定跡帳のタブの行。持ち主の依頼と判断 2026-12-07「おすすめの通りで」）。
//   - 行の右端の ≡（つまみ）を押さえたまま上下に動かすと、行が付いてきて、離した所に入る
//   - 行のほかの所は今まで通り（押すと開く）。つまみは touch-action: none なので、つまみの上ではスクロールしない
//   - 指を画面の上下の端に持っていくと、一覧がスクロールする
//   - キーボード：つまみにフォーカスして ↑・↓ で 1 つずつ動かす
// ライブラリは使わず、Pointer Events（マウス・指・ペンをまとめて扱うブラウザの仕組み）で書く。

import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { dropIndex, moveItem } from '../tree/rowOrder';

/** ドラッグ中の様子 */
interface Drag {
  from: number;
  /** 指が動いた量（スクロールした分も足す） */
  dy: number;
  tops: number[];
  heights: number[];
}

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
  label,
  renderItem,
  onMove,
  testId,
  rowTestId,
}: {
  items: readonly T[];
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
  // ドラッグの途中の値（イベントの中で最新を読むため）
  const live = useRef<{ startY: number; startScroll: number; clientY: number; box: HTMLElement; drag: Drag; raf: number } | null>(null);

  // 画面を離れるときは自動のスクロールを止める
  useEffect(() => () => stopAuto(), []);

  function stopAuto() {
    if (live.current?.raf) cancelAnimationFrame(live.current.raf);
  }

  /** 指の位置とスクロールの量から、ドラッグ中の行の動いた量を出し直す */
  function update() {
    const l = live.current;
    if (!l) return;
    const next = { ...l.drag, dy: l.clientY - l.startY + (l.box.scrollTop - l.startScroll) };
    l.drag = next;
    setDrag(next);
  }

  /** 指が端にあれば少しずつスクロールする（指を止めていても続ける） */
  function autoScroll() {
    const l = live.current;
    if (!l) return;
    const v = viewRect(l.box);
    let step = 0;
    if (l.clientY < v.top + EDGE) step = -Math.ceil(((v.top + EDGE - l.clientY) / EDGE) * SCROLL_STEP);
    else if (l.clientY > v.bottom - EDGE) step = Math.ceil(((l.clientY - (v.bottom - EDGE)) / EDGE) * SCROLL_STEP);
    if (step !== 0) {
      const before = l.box.scrollTop;
      l.box.scrollTop = before + step;
      if (l.box.scrollTop !== before) update();
    }
    l.raf = requestAnimationFrame(autoScroll);
  }

  function onDown(e: PointerEvent, index: number) {
    if (e.button !== 0 || !listRef.current) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const rows = Array.from(listRef.current.children) as HTMLElement[];
    const tops = rows.map((r) => r.offsetTop);
    const heights = rows.map((r) => r.offsetHeight);
    const box = scrollParent(listRef.current);
    const d: Drag = { from: index, dy: 0, tops, heights };
    live.current = { startY: e.clientY, startScroll: box.scrollTop, clientY: e.clientY, box, drag: d, raf: 0 };
    setDrag(d);
    live.current.raf = requestAnimationFrame(autoScroll);
  }

  function onMovePointer(e: PointerEvent) {
    const l = live.current;
    if (!l) return;
    l.clientY = e.clientY;
    update();
  }

  /** 指を離した：離した所に入れる。cancel（電話が来た・ブラウザが指を奪ったなど）のときは元のまま */
  function onUp(cancel = false) {
    const l = live.current;
    if (!l) return;
    stopAuto();
    live.current = null;
    setDrag(null);
    if (cancel) return;
    const to = dropIndex(l.drag.tops, l.drag.heights, l.drag.from, l.drag.dy);
    if (to !== l.drag.from) onMove(moveItem(items, l.drag.from, to).map((x) => x.key));
  }

  function onKey(e: KeyboardEvent, index: number) {
    const to = e.key === 'ArrowUp' ? index - 1 : e.key === 'ArrowDown' ? index + 1 : null;
    if (to === null || to < 0 || to >= items.length) return;
    e.preventDefault();
    onMove(moveItem(items, index, to).map((x) => x.key));
    // 動かした後も同じ行のつまみにフォーカスを残す
    requestAnimationFrame(() => {
      const h = listRef.current?.children[to]?.querySelector<HTMLElement>('.sort-handle');
      h?.focus();
    });
  }

  /** 行のずらし方：ドラッグ中の行は指に付いていき、間の行は 1 行ぶん詰める */
  function shift(i: number): string | undefined {
    if (!drag) return undefined;
    if (i === drag.from) return `translateY(${drag.dy}px)`;
    const to = dropIndex(drag.tops, drag.heights, drag.from, drag.dy);
    const h = drag.heights[drag.from];
    if (drag.from < to && i > drag.from && i <= to) return `translateY(${-h}px)`;
    if (to < drag.from && i >= to && i < drag.from) return `translateY(${h}px)`;
    return undefined;
  }

  return (
    <ul ref={listRef} class={`tree-list sortable-list${drag ? ' is-sorting' : ''}`} data-testid={testId}>
      {items.map((item, i) => {
        const handle = (
          <button
            type="button"
            class="sort-handle"
            aria-label={`${label(item)} を並び替える（↑↓で動かす）`}
            data-testid="sort-handle"
            onPointerDown={(e) => onDown(e, i)}
            onPointerMove={onMovePointer}
            onPointerUp={() => onUp()}
            onPointerCancel={() => onUp(true)}
            onKeyDown={(e) => onKey(e, i)}
          >
            <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
              <path d="M4 6h12M4 10h12M4 14h12" />
            </svg>
          </button>
        );
        const t = shift(i);
        return (
          <li
            key={item.key}
            class={`tree-row sortable-item${drag?.from === i ? ' is-dragging' : ''}`}
            style={t ? { transform: t } : undefined}
            data-testid={rowTestId}
            data-key={item.key}
          >
            {renderItem(item, handle)}
          </li>
        );
      })}
    </ul>
  );
}
