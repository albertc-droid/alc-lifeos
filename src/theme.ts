import { useColorScheme, useWindowDimensions } from 'react-native';
import { useClock } from '@/lib/clock';
import { isEveningHour } from '@/lib/evening';
import { useStore } from '@/lib/store';
import { palettes, WIDE, type Theme } from '@/tokens';

export { font, PAGE, palettes, radius, space, type, WIDE } from '@/tokens';
export type { Theme } from '@/tokens';

/** True in the evening window (Settings → Evening mode). */
export function useEvening(): boolean {
  const from = useStore((s) => s.settings.eveningFrom);
  const hour = useClock((s) => s.hour);
  return isEveningHour(hour, from);
}

/** Active palette: evening forces dark; otherwise Settings → Appearance (System / Light / Dark). */
export function useTheme(): Theme {
  const scheme = useColorScheme();
  const appearance = useStore((s) => s.settings.appearance ?? 'system');
  const evening = useEvening();
  const dark = evening || appearance === 'dark' || (appearance === 'system' && scheme === 'dark');
  return dark ? palettes.dark : palettes.light;
}

/** Desktop web, iPad, Mac: sidebar nav and a side column. */
export function useWide(): boolean {
  return useWindowDimensions().width >= WIDE;
}
