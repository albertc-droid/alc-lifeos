// Buddy's chat and settings. Device-only (not synced): the chat can hold journal-derived text,
// and which AI to use depends on the device (a local model only runs on the computer that has it).
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import type { ChatMsg } from './buddy';
import { BACKUPS, type Backup } from './fallback';

/**
 * Buddy's order of brains (v1.25.0): 'auto' = the local model if one is set up, then the free services, Claude last (the default);
 * 'claude' = Claude first; 'local' = the local model first, and only that when "When it doesn't answer" is off. See fallback.ts.
 */
export type Provider = 'auto' | 'claude' | 'local';
/** Which Claude answers everyday chats and the morning briefing (v1.20.0). The heavy jobs always use Sonnet. */
export type Everyday = 'haiku' | 'sonnet';

interface BuddyState {
  provider: Provider;
  /** OpenAI-compatible base URL of the local model server, e.g. http://localhost:11434/v1 (Ollama). */
  localUrl: string;
  localModel: string;
  /** Claude model for everyday chats and the briefing. Missing on older installs = haiku. */
  everyday: Everyday;
  /** With a local model: answer with Claude when the local server doesn't answer (PC asleep, off Tailscale). */
  localFallback: boolean;
  /** Online lookups (v1.24.0): Buddy may look up public facts (only the question goes to the web search). Missing = on. */
  lookups: boolean;
  /** Free backups (v1.25.0): the free services on the server (Groq, Cloudflare, OpenRouter). Missing = on. */
  free: boolean;
  /** Which free services may be asked (the server skips one that has no key). Missing = all three. */
  backups: Backup[];
  /** Gemini reads receipt photos when the others can't (v1.57.1). Missing = on; the free-services switch turns it off too. */
  gemini?: boolean;
  /** Voice input (v1.34.0): the mic in Buddy's chat and quick capture. Missing = on, except Local model with the free services off (voiceAllowed). */
  voice?: boolean;
  chat: ChatMsg[];
  /** "Let Buddy read my journal" for this chat: off by default, reset by New chat. */
  readJournal: boolean;
  /** Waiting for a reply (not saved). */
  busy: boolean;
  /** The question Buddy is looking up online right now, for "Looking up …" (not saved). */
  looking: string | null;

  set(p: Partial<Pick<BuddyState, 'provider' | 'localUrl' | 'localModel' | 'everyday' | 'localFallback' | 'lookups' | 'free' | 'backups' | 'gemini' | 'voice' | 'readJournal' | 'busy' | 'looking'>>): void;
  push(m: ChatMsg): void;
  update(id: string, fn: (m: ChatMsg) => ChatMsg): void;
  drop(id: string): void;
  newChat(): void;
}

const MAX_KEPT = 80;

export const useBuddy = create<BuddyState>()(
  persist(
    (set) => ({
      provider: 'auto',
      localUrl: 'http://localhost:11434/v1',
      localModel: '',
      everyday: 'haiku',
      localFallback: true,
      lookups: true,
      free: true,
      backups: BACKUPS,
      chat: [],
      readJournal: false,
      busy: false,
      looking: null,
      set: (p) => set(p),
      push: (m) => set((s) => ({ chat: [...s.chat, m].slice(-MAX_KEPT) })),
      update: (id, fn) => set((s) => ({ chat: s.chat.map((m) => (m.id === id ? fn(m) : m)) })),
      drop: (id) => set((s) => ({ chat: s.chat.filter((m) => m.id !== id) })),
      newChat: () => set({ chat: [], readJournal: false }),
    }),
    {
      name: 'lifeos-buddy-v1',
      // v1 (2026-12-08): "Claude" was the old default, so everyone saved on it moves to the new free-first order once.
      version: 1,
      migrate: (saved, version) => {
        const s = (saved ?? {}) as { provider?: string };
        return (version < 1 && s.provider === 'claude' ? { ...s, provider: 'auto' } : s) as unknown as BuddyState;
      },
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ provider, localUrl, localModel, everyday, localFallback, lookups, free, backups, gemini, voice, chat, readJournal }) => ({ provider, localUrl, localModel, everyday, localFallback, lookups, free, backups, gemini, voice, chat, readJournal }),
    },
  ),
);
