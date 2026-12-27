// The reset's draft (v1.52.0), kept on this device so leaving halfway loses nothing. Not synced: nothing counts until "Save it".
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { emptyDraft, type ResetDraft } from './reset';

export type ResetStep = 'look' | 'goals' | 'tasks' | 'pick' | 'save';
interface ResetState {
  step: ResetStep | null;
  draft: ResetDraft;
  go(step: ResetStep | null): void;
  set(changes: Partial<ResetDraft>): void;
  reset(): void;
}

export const useReset = create<ResetState>()(
  persist(
    (set) => ({
      step: null,
      draft: emptyDraft(),
      go: (step) => set({ step }),
      set: (changes) => set((s) => ({ draft: { ...s.draft, ...changes } })),
      reset: () => set({ step: null, draft: emptyDraft() }),
    }),
    { name: 'lifeos-reset-v1', storage: createJSONStorage(() => AsyncStorage), partialize: ({ step, draft }) => ({ step, draft }) },
  ),
);
