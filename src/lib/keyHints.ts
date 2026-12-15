import { create } from 'zustand';

/**
 * Key hints (v1.30.0): hold Ctrl (or ⌘ on a Mac) on the website and every shortcut key shows as a small badge on
 * the part of the screen it opens; let go and they fade away. The listener is in src/components/Shortcuts.tsx,
 * the badge is `KeyBadge` there. Pure parts here, so tests can check them.
 */

/** How long Ctrl has to stay down, alone, before the badges show. Short presses (Ctrl K, Ctrl C…) never flash them. */
export const HINT_DELAY_MS = 350;

interface HintState { on: boolean; set: (on: boolean) => void }
export const useKeyHints = create<HintState>((set) => ({ on: false, set: (on) => set({ on }) }));

export interface HintKey { key: string; altKey?: boolean; shiftKey?: boolean; repeat?: boolean }

/** Is this key press Ctrl (or ⌘ on a Mac) going down on its own? */
export function isHintKey(e: HintKey, mac: boolean): boolean {
  return (e.key === 'Control' || (mac && e.key === 'Meta')) && !e.altKey && !e.shiftKey;
}

/**
 * What a key press does to the badges: 'start' (Ctrl went down: start the short wait), 'keep' (Ctrl still held,
 * the key repeating), 'stop' (any other key: Ctrl was part of a combination like Ctrl C, so hide them).
 */
export function hintOnKeyDown(e: HintKey, mac: boolean): 'start' | 'keep' | 'stop' {
  if (isHintKey(e, mac)) return e.repeat ? 'keep' : 'start';
  return 'stop';
}
