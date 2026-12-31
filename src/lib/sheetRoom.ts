/**
 * How much room an iPhone sheet leaves for the keyboard: from the keyboard's top edge to the bottom of the screen.
 * At most 60 % of the screen, so a keyboard that reports an odd size can't squeeze the sheet to nothing (as search does).
 */
export function keyboardRoom(keyboardTop: number, screen: number): number {
  if (!Number.isFinite(keyboardTop) || !Number.isFinite(screen)) return 0;
  return Math.round(Math.min(Math.max(screen - keyboardTop, 0), screen * 0.6));
}
