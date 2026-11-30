import { create } from 'zustand';

/** The current hour, shared by every component and refreshed every 30 s (one timer for the app). */
export const useClock = create<{ hour: number }>(() => ({ hour: new Date().getHours() }));

let timer: ReturnType<typeof setInterval> | null = null;
export function startClock() {
  if (timer) return;
  timer = setInterval(() => {
    const hour = new Date().getHours();
    if (hour !== useClock.getState().hour) useClock.setState({ hour });
  }, 30_000);
}
