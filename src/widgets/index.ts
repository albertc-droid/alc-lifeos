// Types-only stand-in (and the website's, which has no widgets). The phones load index.ios.ts / index.android.ts.
import type { LiveActivityFactory, Widget } from 'expo-widgets';
import type { FocusActivityProps, HighlightProps, NowNextProps, TodayProps } from '@/lib/widgetData';

export const Today: Widget<TodayProps> | null = null;
export const NowNext: Widget<NowNextProps> | null = null;
export const Highlight: Widget<HighlightProps> | null = null;
export const Capture: Widget<{ u: number }> | null = null;
export const Focus: LiveActivityFactory<FocusActivityProps> | null = null;
