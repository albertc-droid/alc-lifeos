// The Hub (v1.23.0): one place for every part of Buddy, hub and spoke. Pure, so Node can test it.

/** Every tile, in its resting order. Journal, Goals, Tasks and Today are tabs, so they aren't tiles. */
export const HUB_IDS = ['time', 'habits', 'drift', 'renewals', 'decisions', 'files', 'notes', 'reading', 'money', 'trips', 'people', 'letters', 'experiments', 'review', 'recap', 'insights', 'health', 'buddy', 'settings'] as const;
export type HubId = (typeof HUB_IDS)[number];

/** Pinned until the user changes it: Time & focus, and Habits (which lost its tab to the Hub). */
export const DEFAULT_PINNED: HubId[] = ['time', 'habits'];
export const MAX_PINNED = 4;

const valid = (ids: readonly string[] | undefined | null): HubId[] =>
  [...new Set((ids ?? []).filter((x): x is HubId => (HUB_IDS as readonly string[]).includes(x)))];

/** Pinned tiles (in pin order) and the rest (in resting order). `pinned` missing = the defaults. */
export function hubOrder(pinned: readonly string[] | undefined | null): { pinned: HubId[]; rest: HubId[] } {
  const p = pinned == null ? DEFAULT_PINNED : valid(pinned).slice(0, MAX_PINNED);
  return { pinned: p, rest: HUB_IDS.filter((x) => !p.includes(x)) };
}

/**
 * Pin or unpin a tile. A new pin goes to the end; when already at the maximum, the oldest pin makes room.
 * Returns the new list and what happened, for the little note the hub shows.
 */
export function togglePin(pinned: readonly string[] | undefined | null, id: HubId): { pinned: HubId[]; did: 'pinned' | 'unpinned'; dropped?: HubId } {
  const cur = hubOrder(pinned).pinned;
  if (cur.includes(id)) return { pinned: cur.filter((x) => x !== id), did: 'unpinned' };
  const next = [...cur, id];
  const dropped = next.length > MAX_PINNED ? next.shift() : undefined;
  return { pinned: next, did: 'pinned', dropped };
}
