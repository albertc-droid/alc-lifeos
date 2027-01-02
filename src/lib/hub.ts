// The Hub (v1.23.0): one place for every part of Buddy, hub and spoke. Pure, so Node can test it.

/** Every tile, in its resting order. Journal, Goals, Tasks and Today are tabs, so they aren't tiles. */
export const HUB_IDS = ['time', 'habits', 'drift', 'routines', 'renewals', 'decisions', 'files', 'notes', 'reading', 'money', 'trips', 'people', 'letters', 'experiments', 'missions', 'bets', 'museum', 'machine', 'review', 'recap', 'insights', 'health', 'buddy', 'settings'] as const;
export type HubId = (typeof HUB_IDS)[number];

/** Pinned until the user changes it: Time & focus, and Habits (which lost its tab to the Hub). */
export const DEFAULT_PINNED: HubId[] = ['time', 'habits'];
export const MAX_PINNED = 4;

const valid = (ids: readonly string[] | undefined | null): HubId[] =>
  [...new Set((ids ?? []).filter((x): x is HubId => (HUB_IDS as readonly string[]).includes(x)))];

export interface HubArrangement { pinned: HubId[]; rest: HubId[] }

/**
 * Pinned tiles and the rest, each in the user's own order (v1.78.0). `pinned` missing = the defaults; `rest` missing = the
 * resting order. A tile the saved order doesn't know (new in an update, or unpinned by an older version) goes right after
 * its neighbour in the resting order, so it turns up where you'd expect and never goes missing.
 */
export function hubOrder(pinned: readonly string[] | undefined | null, rest?: readonly string[] | null): HubArrangement {
  const p = pinned == null ? [...DEFAULT_PINNED] : valid(pinned).slice(0, MAX_PINNED);
  const r = valid(rest).filter((x) => !p.includes(x));
  HUB_IDS.forEach((id, i) => {
    if (p.includes(id) || r.includes(id)) return;
    let at = 0;
    for (let j = i - 1; j >= 0; j--) { const k = r.indexOf(HUB_IDS[j]); if (k >= 0) { at = k + 1; break; } }
    r.splice(at, 0, id);
  });
  return { pinned: p, rest: r };
}

/** A place on the Hub: in the pinned rows on top, or in the grid under them. */
export interface Spot { zone: 'pinned' | 'rest'; index: number }

/** Move a tile to a spot; the others close up and make room. With the pins full, the last one drops to the top of the grid. */
export function place(o: HubArrangement, id: HubId, spot: Spot): HubArrangement & { dropped?: HubId } {
  const pinned = o.pinned.filter((x) => x !== id);
  const rest = o.rest.filter((x) => x !== id);
  if (spot.zone === 'rest') {
    rest.splice(Math.max(0, Math.min(rest.length, spot.index)), 0, id);
    return { pinned, rest };
  }
  const dropped = pinned.length >= MAX_PINNED ? pinned.pop() : undefined;
  pinned.splice(Math.max(0, Math.min(pinned.length, spot.index)), 0, id);
  if (dropped) rest.unshift(dropped);
  return { pinned, rest, dropped };
}

/** Pin a tile (last of the pins; when they're full the last one makes room) or unpin it (to the top of the grid). */
export function togglePin(o: HubArrangement, id: HubId): HubArrangement & { did: 'pinned' | 'unpinned'; dropped?: HubId } {
  if (o.pinned.includes(id)) return { ...place(o, id, { zone: 'rest', index: 0 }), did: 'unpinned' };
  return { ...place(o, id, { zone: 'pinned', index: MAX_PINNED }), did: 'pinned' };
}

/** One place earlier or later, for screen readers: the pins lead into the grid. */
export function nudge(o: HubArrangement, id: HubId, by: 1 | -1): HubArrangement {
  const p = o.pinned.indexOf(id);
  if (p >= 0) return p + by >= o.pinned.length ? place(o, id, { zone: 'rest', index: 0 }) : place(o, id, { zone: 'pinned', index: Math.max(0, p + by) });
  const r = o.rest.indexOf(id);
  return r + by < 0 ? place(o, id, { zone: 'pinned', index: MAX_PINNED }) : place(o, id, { zone: 'rest', index: r + by });
}

export const sameOrder = (a: HubArrangement, b: HubArrangement) => a.pinned.join() === b.pinned.join() && a.rest.join() === b.rest.join();

// ---------- where everything sits ----------

export interface Rect { x: number; y: number; w: number; h: number }
export const HUB_GAP = 10;
/** Between the pinned rows and the grid */
export const ZONE_GAP = 28;
/** How far into another tile's place the finger must be before the tiles move, so they don't flicker on an edge */
const INSET = 8;

/**
 * Every tile's place. Pinned rows are full width; in the grid, tiles side by side are as tall as the tallest of their row
 * (v1.24.3, user: a tile should match the one next to it, rows may differ). `heightOf`: how tall a tile wants to be.
 */
export function hubLayout(o: HubArrangement, width: number, cols: number, heightOf: (id: HubId, big: boolean) => number): { rects: Partial<Record<HubId, Rect>>; height: number } {
  const rects: Partial<Record<HubId, Rect>> = {};
  let y = 0;
  for (const id of o.pinned) { const h = heightOf(id, true); rects[id] = { x: 0, y, w: width, h }; y += h + HUB_GAP; }
  if (o.pinned.length) y += ZONE_GAP - HUB_GAP;
  const w = Math.floor((width - HUB_GAP * (cols - 1)) / cols);
  for (let i = 0; i < o.rest.length; i += cols) {
    const row = o.rest.slice(i, i + cols);
    const h = Math.max(...row.map((id) => heightOf(id, false)));
    row.forEach((id, c) => { rects[id] = { x: c * (w + HUB_GAP), y, w, h }; });
    y += h + HUB_GAP;
  }
  return { rects, height: Math.max(0, y - HUB_GAP) };
}

/**
 * The spot under the finger at (x, y), given where the tiles are now; null = stay put (between two tiles, or just over an
 * edge). Above everything is the first pin, below everything is the last place in the grid.
 */
export function spotAt(o: HubArrangement, rects: Partial<Record<HubId, Rect>>, x: number, y: number): Spot | null {
  const lastPin = o.pinned.length ? rects[o.pinned[o.pinned.length - 1]]! : null;
  if (y < (lastPin ? lastPin.y + lastPin.h + ZONE_GAP / 2 : 0)) {
    const i = o.pinned.findIndex((id) => y < rects[id]!.y + rects[id]!.h);
    if (i <= 0 && y < INSET) return { zone: 'pinned', index: 0 };
    if (i < 0) return { zone: 'pinned', index: o.pinned.length - (o.pinned.length ? 1 : 0) };
    const r = rects[o.pinned[i]]!;
    return y > r.y + INSET && y < r.y + r.h - INSET ? { zone: 'pinned', index: i } : null;
  }
  if (!o.rest.length) return { zone: 'rest', index: 0 };
  const last = rects[o.rest[o.rest.length - 1]]!;
  if (y > last.y + last.h || (y > last.y + INSET && x > last.x + last.w + INSET)) return { zone: 'rest', index: o.rest.length };
  const inside = (r: Rect) => x > r.x + INSET && x < r.x + r.w - INSET && y > r.y + INSET && y < r.y + r.h - INSET;
  const i = o.rest.findIndex((id) => inside(rects[id]!));
  return i < 0 ? null : { zone: 'rest', index: i };
}
