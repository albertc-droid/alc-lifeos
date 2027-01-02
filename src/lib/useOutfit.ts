// What Buddy has on right now (easter eggs, v1.57.0).
import { useClock } from './clock';
import { useEggs } from './eggStore';
import { allFound, EGGS, eggRecord, outfitNow, PRIZES, type EggData, type WearId } from './eggs';
import { today, useStore } from './store';

type State = ReturnType<typeof useStore.getState>;

export const eggData = (s: State, hour: number): EggData => ({
  drift: Object.values(s.drift ?? {}), habits: Object.values(s.habits), spends: Object.values(s.spends ?? {}),
  incomes: Object.values(s.incomes ?? {}), journal: s.journal, today: today(), hour,
});

export const foundSet = (prefs: State['prefs']) => new Set<string>(EGGS.map((e) => e.id).filter((id) => { const r = prefs?.[eggRecord(id)]; return !!r && !r.deleted; }));

export const prizeSet = (prefs: State['prefs']) => new Set<string>(PRIZES.map((e) => e.id).filter((id) => { const r = prefs?.[eggRecord(id)]; return !!r && !r.deleted; }));

export function useOutfit(): { outfit: WearId | null; golden: boolean } {
  const hour = useClock((s) => s.hour);
  const moustache = useEggs((s) => s.moustache);
  // Strings and booleans out of the selectors, so faces only redraw when what he wears changes.
  const outfit = useStore((s) => outfitNow(eggData(s, hour), s.settings.outfit, moustache));
  const golden = useStore((s) => !!s.settings.golden && allFound(foundSet(s.prefs)));
  return { outfit, golden };
}
