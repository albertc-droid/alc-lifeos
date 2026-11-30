import { useColorScheme } from 'react-native';

const light = {
  bg: '#FFFFFF',
  card: '#F3F7F5',
  ink: '#0F1F19',
  mute: '#5B6D65',
  line: '#E1EAE5',
  brand: '#0F3D2E',
  brandInk: '#FFFFFF',
  brandMute: '#A9C9BB',
  accent: '#FF6A3D',
  accentInk: '#FFFFFF',
  good: '#16A34A',
  late: '#DC2626',
  input: '#FFFFFF',
};

const dark: typeof light = {
  bg: '#0B1612',
  card: '#12221C',
  ink: '#E8F1EC',
  mute: '#93A89E',
  line: '#203A30',
  brand: '#0F3D2E',
  brandInk: '#FFFFFF',
  brandMute: '#9DBFB0',
  accent: '#FF7A50',
  accentInk: '#1A0B05',
  good: '#4ADE80',
  late: '#F87171',
  input: '#0E1C17',
};

export type Theme = typeof light;

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}

export const radius = { s: 10, m: 14, l: 20 };
export const space = (n: number) => n * 4;
