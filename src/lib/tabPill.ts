// Tab bar pill (v1.18.0): where the finger is, in tabs. Pure, so Node can test it.

/** The tabs share the bar's width equally, with this gap between them (v1.77.0; they were 56 px each before). */
export const TAB_GAP = 2;
/** The bar's margin from the screen's sides and bottom, as Apple's floating tab bar sits. */
export const BAR_MARGIN = 21;
/** Wider than this (a small tablet, a narrow browser window) the bar stops growing and sits in the middle. */
export const BAR_MAX = 520;
export const BAR_H = 62;

/** One tab's width in a tab row this wide. */
export const tabWidth = (row: number, count: number) => Math.max(0, (row - TAB_GAP * (count - 1)) / count);

/**
 * How far the bar sits above the screen's bottom edge. On iPhone as low as Apple's (over the home bar's room);
 * elsewhere above the whole safe area, so Android's buttons are never covered.
 */
export const barBottom = (inset: number, ios: boolean) => (ios ? Math.max(inset - 13, BAR_MARGIN) : Math.max(inset, 12) + 8);

/** A finger's x (px from the tab row's left edge) → a position in tab units (0 = first tab's centre), clamped. */
export function tabUnits(px: number, count: number, tabW: number): number {
  const u = (px - tabW / 2) / (tabW + TAB_GAP);
  return Math.max(0, Math.min(count - 1, u));
}

/** The tab under a position in tab units. */
export const nearestTab = (u: number, count: number) => Math.max(0, Math.min(count - 1, Math.round(u)));

/**
 * How much a tab's icon grows under the glass lens: 1 right under its centre, fading to 0 one tab away.
 * Used as the interpolation the bar draws with; kept here so the shape is tested.
 */
export const lensProximity = (u: number, i: number) => Math.max(0, 1 - Math.abs(u - i));
