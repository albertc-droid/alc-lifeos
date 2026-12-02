// Tab bar pill (v1.18.0): where the finger is, in tabs. Pure, so Node can test it.

/** Each phone tab is 56 px wide with a 2 px gap. */
export const TAB_W = 56;
export const TAB_GAP = 2;
export const TAB_STEP = TAB_W + TAB_GAP;

/** A finger's x (px from the tab row's left edge) → a position in tab units (0 = first tab's centre), clamped. */
export function tabUnits(px: number, count: number): number {
  const u = (px - TAB_W / 2) / TAB_STEP;
  return Math.max(0, Math.min(count - 1, u));
}

/** The tab under a position in tab units. */
export const nearestTab = (u: number, count: number) => Math.max(0, Math.min(count - 1, Math.round(u)));

/**
 * How much a tab's icon grows under the glass lens: 1 right under its centre, fading to 0 one tab away.
 * Used as the interpolation the bar draws with; kept here so the shape is tested.
 */
export const lensProximity = (u: number, i: number) => Math.max(0, 1 - Math.abs(u - i));
