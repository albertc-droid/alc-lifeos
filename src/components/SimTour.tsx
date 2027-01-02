import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { visit } from '@/components/LittleBuddy';
import { useArranging } from '@/components/HubBoard';
import { startRoutine } from '@/components/Routines';
import { useBuddy } from '@/lib/buddyStore';
import { simUpload } from '@/lib/simUpload';
import { today, useStore, type Settings } from '@/lib/store';

/**
 * Only in the iPhone simulator check's build (EXPO_PUBLIC_SIM_CHECK, .github/workflows/ios-sim-check.yml): once the
 * screens are up, Buddy walks through his own pages, sheets and swaps while the check takes pictures. Each step is
 * written to the phone's log and to storage, and the check fails unless it finds "done": until 1.62 it opened pages by link, iOS asked
 * "Open in Buddy?" with nobody to tap Open, and it passed without having opened anything.
 */
export const SIM_KEY = 'sim-tour';

/** A made-up chat, long enough to scroll: the sheet should open at its end, under the header. */
const chat = () => useBuddy.setState({
  chat: Array.from({ length: 12 }, (_, i) => ({
    id: `sim${i}`, role: i % 2 ? 'buddy' as const : 'user' as const, at: Date.now(),
    text: i % 2 ? `Answer ${(i + 1) / 2}. You did two of three tasks today, and the week looks calm. Want me to plan tomorrow morning?` : `Question ${i / 2 + 1}: how is my week going?`,
  })),
});

const say = (text: string) => useBuddy.setState((s) => ({ chat: [...s.chat, { id: `new${Date.now()}`, role: 'buddy' as const, at: Date.now(), text }] }));
const look = (settings: Partial<Settings>) => useStore.getState().setSettings(settings);

const STEPS: [string, () => void][] = [
  ['daylight', () => look({ eveningFrom: null, appearance: 'light' })],
  ['goals', () => router.navigate('/goals')],
  ['little buddy drops in', () => { look({ outfit: { id: 'party', on: today() } }); visit(); setTimeout(() => look({ outfit: null }), 5000); }],
  ['hub', () => router.navigate('/hub')],
  ['hub arranging', () => { useArranging.setState({ on: true }); useStore.getState().upsert('prefs', { id: 'main', updatedAt: 0, hubPinned: ['money', 'time'], hubRest: ['files', 'notes', 'habits'] }); }],
  ['search', () => router.push('/search')],
  ['search closed', () => router.back()],
  ['add menu', () => router.push('/add')],
  ['menu to task sheet', () => router.replace('/task')],
  ['task sheet closed', () => router.back()],
  ['capture sheet', () => router.push('/capture')],
  ['capture to spend sheet', () => router.replace('/spend')],
  ['spend to split sheet', () => router.replace('/split')],
  ['split to budgets sheet', () => router.replace('/money-budget')],
  ['budgets to pocket sheet', () => router.replace('/money-pot')],
  ['pocket to block sheet', () => router.replace('/block')],
  ['block to dump sheet', () => router.replace('/dump')],
  ['dump to half sheet', () => router.replace('/spare')],
  ['half sheet closed', () => router.back()],
  ['dark', () => look({ appearance: 'dark' })],
  ['buddy sheet with a chat', () => { chat(); router.push('/buddy'); }],
  ['a reply flows in', () => say('You did two of three tasks today, and the week looks calm. '.repeat(3))],
  ['buddy sheet to memory page', () => router.replace('/memory' as Href)],
  ['back to goals', () => router.back()],
  ['settings', () => router.push('/settings')],
  ['settings closed', () => router.back()],
  ['capture again', () => router.push({ pathname: '/capture', params: { text: 'Pay rent fri 9am' } })],
  ['spend again', () => router.replace('/spend')],
  ['split again', () => router.replace('/split')],
  ['dump again', () => router.replace('/dump')],
  ['dump to snap sheet', () => router.replace('/snap' as Href)],
  ['snap closed', () => router.back()],
  ['experiments', () => router.push('/experiments' as Href)],
  ['experiments to cost per use', () => router.replace('/gear' as Href)],
  ['cost per use to museum', () => router.replace('/museum' as Href)],
  ['museum to time machine', () => router.replace('/time-machine' as Href)],
  ['time machine to missions', () => router.replace('/missions' as Href)],
  ['missions to bets', () => router.replace('/bets' as Href)],
  ['bets to routines', () => router.replace('/routines' as Href)],
  ['a routine running', () => { useStore.getState().upsert('prefs', { id: 'routine-sim', updatedAt: 0, routine: { name: 'Morning', part: 'morning', log: {}, createdAt: 1, steps: [{ id: 'a', title: 'Stretch', mins: 5 }, { id: 'b', title: 'Shower' }] } }); startRoutine('routine-sim', true); }],
  ['routine closed', () => router.back()],
  ['a note', () => { useStore.getState().upsert('notes', { id: 'simnote', text: 'Ideas for spring\nPaint the balcony, plant basil.', areaId: null, tags: ['home'], filed: false, media: [], createdAt: Date.now(), updatedAt: Date.now() }); router.push({ pathname: '/note', params: { id: 'simnote' } }); }],
  ['note options sheet', () => router.push({ pathname: '/note-options', params: { id: 'simnote' } })],
  ['note and options closed', () => router.dismiss(2)],
  ['filled task sheet', () => router.push({ pathname: '/task', params: { title: 'Call the bank fri 3pm' } })],
  ['filled task sheet closed', () => router.back()],
  ['done', () => look({ appearance: 'system' })],
];
const SETTLE = 60_000; // GitHub's Macs are busy just after the simulator starts: a picture then takes 10 to 25 s, later 1 s
const EVERY = 6000; // time for each move to finish and be photographed

export function SimTour() {
  useEffect(() => {
    // Android's check (android-check.yml) is only about uploads: no walk.
    if (Platform.OS === 'android') { void simUpload('carry on').then(() => simUpload('start')); return; }
    let i = 0;
    const step = () => {
      const [name, run] = STEPS[i++];
      run();
      const line = `${name} (${i} of ${STEPS.length})`;
      console.log(`${SIM_KEY}: ${line}`); // the check follows the phone's log
      void AsyncStorage.setItem(SIM_KEY, line).catch(() => {}); // and looks here too
      if (i < STEPS.length) id = setTimeout(step, EVERY);
      else void simUpload('start');
    };
    let id = setTimeout(step, SETTLE);
    void simUpload('carry on');
    return () => clearTimeout(id);
  }, []);
  return null;
}
