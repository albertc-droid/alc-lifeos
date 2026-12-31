import * as Linking from 'expo-linking';
import { router, type Href } from 'expo-router';
import { useEffect } from 'react';
import { motionNote } from './Motion';

/**
 * Only in the iPhone simulator check's build (EXPO_PUBLIC_SIM_CHECK, .github/workflows/ios-sim-check.yml): opening
 * lifeos://?tour=1 walks through the swaps a link can't make (a menu into a sheet, a sheet into a page), the ones most
 * likely to upset iOS, while the check takes pictures. Times are milliseconds after the link.
 */
const STEPS: [number, string, () => void][] = [
  [2000, 'add menu', () => router.push('/add')],
  [4500, 'menu to task sheet', () => router.replace('/task')],
  [9500, 'task sheet closed', () => router.back()],
  [11500, 'buddy sheet', () => router.push('/buddy')],
  [15500, 'buddy sheet to memory page', () => router.replace('/memory' as Href)],
  [18500, 'back to today', () => router.back()],
  [20500, 'task sheet from today', () => router.push({ pathname: '/task', params: { title: 'Call the bank fri 3pm' } })],
  [24000, 'tour done', () => router.back()],
];

export function SimTour() {
  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];
    const sub = Linking.addEventListener('url', ({ url }) => {
      if (!/[?&]tour=1/.test(url)) return;
      for (const [at, name, run] of STEPS) timers.push(setTimeout(() => { motionNote(`tour: ${name}`); run(); }, at));
    });
    return () => { sub.remove(); timers.forEach(clearTimeout); };
  }, []);
  return null;
}
