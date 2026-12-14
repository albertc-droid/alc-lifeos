// Formatting for the full-page note writer (v1.27.0), like Apple Notes' keyboard bar: bulleted list, indent / outdent,
// move a line up / down, quote, divider. Notes stay plain text, so every tool works on the line prefixes below and
// reads fine anywhere (Buddy, search, a journal entry, a share sheet). Pure functions, tested in tests/noteFormat.test.ts.

export type Sel = { start: number; end: number };
export type Edit = { text: string; sel: Sel };

export const BULLET = '• ';
export const QUOTE = '│ ';
export const INDENT = '    ';
export const DIVIDER = '──────────';

/** The lines a selection touches: [first line start, last line end) and each line's start offset. */
function lines(text: string, sel: Sel) {
  const a = Math.max(0, Math.min(sel.start, sel.end, text.length));
  const b = Math.max(0, Math.min(Math.max(sel.start, sel.end), text.length));
  const from = text.lastIndexOf('\n', a - 1) + 1;
  // A selection ending right at the start of a line doesn't take that line.
  const bb = b > a && text[b - 1] === '\n' ? b - 1 : b;
  const nl = text.indexOf('\n', bb);
  const to = nl < 0 ? text.length : nl;
  return { from, to, rows: text.slice(from, to).split('\n') };
}

/** Indent, then the marker (a bullet or a quote bar), then the words. */
function parts(row: string) {
  const m = /^( *)(• |│ )?(.*)$/s.exec(row)!;
  return { pad: m[1], mark: m[2] ?? '', rest: m[3] };
}

/** Rewrite each touched line; the cursor moves with the text before it on its line. */
function perLine(text: string, sel: Sel, f: (row: string) => string): Edit {
  const { from, to, rows } = lines(text, sel);
  const out = rows.map(f);
  // The cursor stays after the same words: a marker added or removed at the start of its line moves it with it.
  const shift = (pos: number) => {
    let start = from;
    let moved = from;
    for (let i = 0; i < rows.length; i++) {
      const end = start + rows[i].length;
      if (pos <= end) return moved + Math.max(0, Math.min(pos - start + out[i].length - rows[i].length, out[i].length));
      start = end + 1;
      moved += out[i].length + 1;
    }
    return pos + moved - start;
  };
  return { text: text.slice(0, from) + out.join('\n') + text.slice(to), sel: { start: shift(sel.start), end: shift(sel.end) } };
}

const toggleMark = (mark: string) => (text: string, sel: Sel): Edit => {
  const { rows } = lines(text, sel);
  const all = rows.filter((r) => r.trim()).every((r) => parts(r).mark === mark) && rows.some((r) => r.trim());
  return perLine(text, sel, (r) => {
    const p = parts(r);
    if (all) return p.pad + p.rest;
    if (!r.trim() && rows.length > 1) return r;
    return p.pad + mark + p.rest;
  });
};

export const toggleBullet = toggleMark(BULLET);
export const toggleQuote = toggleMark(QUOTE);
export const indent = (text: string, sel: Sel) => perLine(text, sel, (r) => INDENT + r);
export const outdent = (text: string, sel: Sel) => perLine(text, sel, (r) => r.replace(/^ {1,4}/, ''));

/** Move the touched lines one line up or down, cursor and all. Nothing to swap with: unchanged. */
export function moveLines(text: string, sel: Sel, dir: -1 | 1): Edit {
  const { from, to } = lines(text, sel);
  const block = text.slice(from, to);
  if (dir < 0) {
    if (from === 0) return { text, sel };
    const pStart = text.lastIndexOf('\n', from - 2) + 1;
    const prev = text.slice(pStart, from - 1);
    const d = -(prev.length + 1);
    return { text: text.slice(0, pStart) + block + '\n' + prev + text.slice(to), sel: { start: sel.start + d, end: sel.end + d } };
  }
  if (to >= text.length) return { text, sel };
  const nEnd = text.indexOf('\n', to + 1) < 0 ? text.length : text.indexOf('\n', to + 1);
  const next = text.slice(to + 1, nEnd);
  const d = next.length + 1;
  return { text: text.slice(0, from) + next + '\n' + block + text.slice(nEnd), sel: { start: sel.start + d, end: sel.end + d } };
}

/** A divider on its own line at the cursor, then a fresh line after it. */
export function insertDivider(text: string, sel: Sel): Edit {
  const at = Math.max(sel.start, sel.end);
  const before = text.slice(0, at);
  const after = text.slice(at);
  const lead = before && !before.endsWith('\n') ? '\n' : '';
  const trail = after.startsWith('\n') ? '' : '\n';
  const out = `${before}${lead}${DIVIDER}${trail}${after}`;
  const cur = before.length + lead.length + DIVIDER.length + 1;
  return { text: out, sel: { start: cur, end: cur } };
}

/**
 * Return pressed on a bullet or quote line: the next line starts the same way. Return on an empty bullet ends the
 * list (the marker goes, no new line), like Apple Notes. `prev` → `next` must be a single typed newline.
 */
export function continueList(prev: string, next: string, caret?: number): Edit | null {
  if (next.length !== prev.length + 1) return null;
  let i = 0;
  while (i < prev.length && prev[i] === next[i]) i++;
  if (next[i] !== '\n' || next.slice(i + 1) !== prev.slice(i)) return null;
  // Between several line breaks the typed one is ambiguous: the cursor says where it went (else the earliest).
  let j = i;
  while (j > 0 && next[j - 1] === '\n') j--;
  i = caret !== undefined && caret >= j && caret <= i ? caret : j;
  const lineStart = next.lastIndexOf('\n', i - 1) + 1;
  const p = parts(next.slice(lineStart, i));
  if (!p.mark) return null;
  if (!p.rest.trim()) {
    // An empty item: end the list (outdented items step out one level first).
    const repl = p.pad ? p.pad.slice(INDENT.length) + p.mark : '';
    const text = next.slice(0, lineStart) + repl + next.slice(i + 1);
    const cur = lineStart + repl.length;
    return { text, sel: { start: cur, end: cur } };
  }
  const prefix = p.pad + p.mark;
  const text = next.slice(0, i + 1) + prefix + next.slice(i + 1);
  const cur = i + 1 + prefix.length;
  return { text, sel: { start: cur, end: cur } };
}
