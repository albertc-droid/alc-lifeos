// What's happening with Buddy's easter eggs on this device right now, and the one way to mark one as found.
import { create } from 'zustand';
import { eggRecord, MOUSTACHE_ODDS, type WearId } from './eggs';
import { success } from './haptics';
import { today, useStore } from './store';

interface EggState {
  /** This visit's luck */
  moustache: boolean;
  /** When the coins last started falling (ms) */
  rainAt: number;
  /** Just found, waiting to be announced */
  news: WearId[];
}

export const useEggs = create<EggState>()(() => ({ moustache: false, rainAt: 0, news: [] }));

export const rollMoustache = () => useEggs.setState({ moustache: Math.random() < MOUSTACHE_ODDS });
export const rain = () => useEggs.setState({ rainAt: Date.now() });
export const clearNews = () => useEggs.setState({ news: [] });

export const isFound = (id: WearId) => { const r = useStore.getState().prefs?.[eggRecord(id)]; return !!r && !r.deleted; };

/** Into the wardrobe, once. */
export function findEgg(id: WearId): void {
  const s = useStore.getState();
  if (!s.hydrated || isFound(id)) return;
  s.upsert('prefs', { id: eggRecord(id), foundOn: today(), updatedAt: Date.now() });
  useEggs.setState((e) => ({ news: [...e.news, id] }));
  success();
}

/** Put something on for the rest of today ('none' takes it all off). */
export const wear = (id: WearId | 'none') => useStore.getState().setSettings({ outfit: { id, on: today() } });
