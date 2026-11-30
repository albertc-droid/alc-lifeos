// Buddy's chat and settings. Device-only (not synced): the chat can hold journal-derived text,
// and which AI to use depends on the device (a local model only runs on the computer that has it).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ChatMsg } from './buddy';

export type Provider = 'claude' | 'local';

interface BuddyState {
  provider: Provider;
  /** OpenAI-compatible base URL of the local model server, e.g. http://localhost:11434/v1 (Ollama). */
  localUrl: string;
  localModel: string;
  chat: ChatMsg[];
  /** "Let Buddy read my journal" for this chat: off by default, reset by New chat. */
  readJournal: boolean;
  /** Waiting for a reply (not saved). */
  busy: boolean;

  set(p: Partial<Pick<BuddyState, 'provider' | 'localUrl' | 'localModel' | 'readJournal' | 'busy'>>): void;
  push(m: ChatMsg): void;
  update(id: string, fn: (m: ChatMsg) => ChatMsg): void;
  drop(id: string): void;
  newChat(): void;
}

const MAX_KEPT = 80;

export const useBuddy = create<BuddyState>()(
  persist(
    (set) => ({
      provider: 'claude',
      localUrl: 'http://localhost:11434/v1',
      localModel: '',
      chat: [],
      readJournal: false,
      busy: false,
      set: (p) => set(p),
      push: (m) => set((s) => ({ chat: [...s.chat, m].slice(-MAX_KEPT) })),
      update: (id, fn) => set((s) => ({ chat: s.chat.map((m) => (m.id === id ? fn(m) : m)) })),
      drop: (id) => set((s) => ({ chat: s.chat.filter((m) => m.id !== id) })),
      newChat: () => set({ chat: [], readJournal: false }),
    }),
    {
      name: 'lifeos-buddy-v1',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ provider, localUrl, localModel, chat, readJournal }) => ({ provider, localUrl, localModel, chat, readJournal }),
    },
  ),
);
