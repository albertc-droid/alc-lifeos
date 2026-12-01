// The Buddy interview's progress, kept on this device so leaving halfway loses nothing. Not synced: it's a draft.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { Answer, Answers } from './interview';

interface InterviewState {
  answers: Answers;
  /** Index of the open question, or -1 before starting */
  step: number;
  followUps: number;
  setAnswer(id: string, a: Partial<Answer>): void;
  go(step: number): void;
  countFollowUp(): void;
  reset(): void;
}

export const useInterview = create<InterviewState>()(
  persist(
    (set) => ({
      answers: {},
      step: -1,
      followUps: 0,
      setAnswer: (id, a) => set((s) => ({ answers: { ...s.answers, [id]: { ...(s.answers[id] ?? { a: '' }), ...a } } })),
      go: (step) => set({ step }),
      countFollowUp: () => set((s) => ({ followUps: s.followUps + 1 })),
      reset: () => set({ answers: {}, step: -1, followUps: 0 }),
    }),
    { name: 'lifeos-interview-v1', storage: createJSONStorage(() => AsyncStorage) },
  ),
);
