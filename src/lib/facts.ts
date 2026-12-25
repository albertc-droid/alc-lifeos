// Buddy's memory (v1.45.0): lasting facts about the user ("I'm paid on the 25th"), kept in their own words and given to
// whichever AI answers. A private fact goes only to the local model. Pure functions, so Node can test them.
import type { Fact } from './types.ts';

export const FACT_MAX = 300;
/** How many the snapshot carries: newest first (the free services' limits are small). */
export const FACTS_FULL = 80;
export const FACTS_LEAN = 25;

/** One tidy line: no line breaks, no full stop at the end, a capital at the start. */
export function tidyFact(text: string): string {
  const s = text.replace(/\s+/g, ' ').trim().replace(/^["“”']+|["“”']+$/g, '').replace(/[.\s]+$/, '').trim().slice(0, FACT_MAX);
  return s ? s[0].toUpperCase() + s.slice(1) : '';
}
const key = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/[^\p{L}\d]+/gu, ' ').trim();
export const sameFact = (a: string, b: string) => key(a) === key(b);

// ---------- what a message asks to keep ----------
const POLITE = String.raw`^\s*(?:(?:hey|ok|okay|hi|oh|and|also|please|pls|buddy|so)\b[\s,]*)*`;
/** "Remember to call Mom" is a task, "remember when we…" a chat, "do you remember…?" a question. */
const NOT_A_FACT = String.raw`(?!(?:to|when|how|why|what|where|who|which|if|the time|me|us|it|this|that\s*(?:$|[.!?])|untuk)\b)`;
const VERB = String.raw`(?:remember|keep in mind|don['’]?t forget|bear in mind|ingat(?:lah)?(?: ya)?)`;
const TELL = new RegExp(String.raw`${POLITE}${VERB}\b[\s,:]*(?:(?:that|bahwa|kalau|kalo)\b\s*)?(?=\S)${NOT_A_FACT}(.+)$`, 'is');

/** Sentences, without splitting "3.30" or "e.g." too eagerly: a stop, then a space and a capital or a number. */
const firstSentence = (s: string) => { const m = /[.!](?=\s+[\p{Lu}\d“"])|\n/u.exec(s); return m ? { head: s.slice(0, m.index), rest: s.slice(m.index + 1) } : { head: s, rest: '' }; };

/** The fact in "Remember (that) I'm paid on the 25th", in their words, or null. */
export function factSaid(said: string | undefined): string | null {
  const m = TELL.exec(said ?? '');
  if (!m) return null;
  const { head } = firstSentence(m[1]);
  if (/\?\s*$/.test(head)) return null;
  const f = tidyFact(head);
  return f.split(' ').length >= 2 ? f : null;
}
/** The message without the fact, so "remember I pay 2jt rent" is never also logged as a spend. */
export function withoutFact(said: string | undefined): string | undefined {
  if (said === undefined || !factSaid(said)) return said;
  return firstSentence(TELL.exec(said)![1]).rest.trim();
}
/** They asked for something to be kept, so it may be saved at once; anything else Buddy thinks of waits on a card. */
export const asksToRemember = (said: string | undefined) =>
  /\b(remember|keep in mind|bear in mind|don['’]?t forget|for future reference|from now on|you should know|make a note that|ingat|catat)\b/i.test(said ?? '') && !/\b(?:do|can|did) you remember\b/i.test(said ?? '');

const SECRET = /\s*[,;.(\-–—]*\s*(?:(?:but|and)\s+)?(?:(?:please\s+)?keep (?:it|this|that) (?:private|secret|between us|to yourself)|(?:it['’]s|this is|that['’]s)\s+(?:private|a secret|secret)|just between us|(?:between|for) (?:us|you and me) only|don['’]?t share (?:it|this|that)|private(?:ly)?|rahasia)\s*[).!]*\s*$/i;
/**
 * A private fact, read by the app itself so the message never reaches any AI: "remember privately that…", "keep this private:
 * …", "remember …, keep it private". Null when it doesn't ask for that.
 */
export function privateFactSaid(said: string): string | null {
  const s = said.replace(/\s+/g, ' ').trim();
  const lead = new RegExp(String.raw`${POLITE}(?:(?:(?:privately|secretly)\s+${VERB}|${VERB}\s+(?:privately|secretly|in private|(?:this\s+)?just between us))\b[\s,:]*(?:that\b\s*)?|(?:keep (?:this|it) (?:private|secret|between us)|(?:this is )?(?:private|secret)|just between us)\s*[:,–—-]\s*(?:${VERB}\b\s*(?:that\b\s*)?)?)(.+)$`, 'i').exec(s);
  if (lead) { const f = tidyFact(lead[1]); return f.split(' ').length >= 2 && !/\?$/.test(f) ? f : null; }
  if (!SECRET.test(s)) return null;
  const f = TELL.exec(s.replace(SECRET, ''));
  const t = f ? tidyFact(f[1]) : '';
  return t.split(' ').length >= 2 ? t : null;
}

// ---------- finding one ----------
const COMMON = new Set('the and for that this with from have has had are was were not but you your about into than then them they what when where who how why can could would should will just like dont doesnt its his her our out all any some more most very also only always never every usually remember forget forgets fact private secret thing things'.split(' '));
/** The words that tell one fact from another. */
export const tellingWords = (s: string): string[] => [...new Set(key(s).split(' ').filter((w) => (w.length >= 3 || /\d/.test(w)) && !COMMON.has(w)))];

/** The fact a model or the user means: its m: id, the same words, or the one that shares clearly the most words. */
export function matchFact<T extends Pick<Fact, 'id' | 'text' | 'deleted'>>(said: string, facts: T[]): T | null {
  const live = facts.filter((f) => !f.deleted);
  const id = said.trim().replace(/^m:/, '');
  const exact = live.find((f) => f.id === id) ?? live.find((f) => sameFact(f.text, said));
  if (exact) return exact;
  const want = tellingWords(said);
  if (!want.length) return null;
  const scored = live.map((f) => { const has = new Set(tellingWords(f.text)); return { f, n: want.filter((w) => has.has(w)).length }; }).sort((a, b) => b.n - a.n);
  const top = scored[0];
  return top && top.n >= Math.ceil(want.length / 2) && top.n > (scored[1]?.n ?? 0) ? top.f : null;
}

export const byNewest = <T extends Pick<Fact, 'createdAt'>>(xs: T[]) => [...xs].sort((a, b) => b.createdAt - a.createdAt);
export const hasPrivate = (xs: Pick<Fact, 'private' | 'deleted'>[]) => xs.some((x) => x.private && !x.deleted);

/**
 * Lines for Buddy's snapshot. `local`: this prompt goes to the local model, the only one that may read private facts. Every
 * other AI is told just how many there are, so it can say so instead of guessing.
 */
export function factSummary(facts: Fact[], opts: { local?: boolean; lean?: boolean } = {}): string[] {
  const live = byNewest(facts.filter((f) => !f.deleted && f.text.trim()));
  const open = live.filter((f) => !f.private || opts.local).slice(0, opts.lean ? FACTS_LEAN : FACTS_FULL);
  const out = open.map((f) => `- m:${f.id} ${f.text.replace(/\s+/g, ' ').trim()}${f.private ? ' (private)' : ''}`);
  const hidden = opts.local ? 0 : live.filter((f) => f.private).length;
  if (hidden) out.push(`- (${hidden} more ${hidden === 1 ? 'is' : 'are'} private and not shown to you; if they ask about something you can't see here, say it may be one only their local model can read)`);
  return out;
}

/**
 * Would this web search give a private fact away? The local model writes the search and can see private facts, so a search
 * with a telling word from one is stopped, unless the user used that word themselves in the message.
 */
export function givesAway(query: string, facts: Pick<Fact, 'text' | 'private' | 'deleted'>[], said: string): boolean {
  const theirs = new Set(tellingWords(said));
  const secret = new Set(facts.filter((f) => f.private && !f.deleted).flatMap((f) => tellingWords(f.text)).filter((w) => !theirs.has(w)));
  return tellingWords(query).some((w) => secret.has(w));
}

export const EXAMPLES = ['I’m paid on the 25th', 'No meetings before 10', 'I’m learning Spanish', 'Keep answers short'];
