// The brain dump's words (v1.53.0), kept on this device until they're sorted, so closing the sheet loses nothing. Not synced.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

interface DumpState { text: string; set(text: string): void }

export const useDump = create<DumpState>()(
  persist(
    (set) => ({ text: '', set: (text) => set({ text }) }),
    { name: 'lifeos-dump-v1', storage: createJSONStorage(() => AsyncStorage), partialize: ({ text }) => ({ text }) },
  ),
);
