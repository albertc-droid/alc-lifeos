// "Send to Buddy" (v1.67.0): the shared text is read from the raw link, not from the router's params, because those are
// decoded twice and a link with "%20" in it arrived broken. Pure, so Node can test it.

/** One decode that never throws: a lone "%" (or a broken run of them) stays as it is. */
function decodeOnce(s: string): string {
  return s.replace(/(?:%[0-9a-f]{2})+/gi, (run) => { try { return decodeURIComponent(run); } catch { return run; } });
}

/**
 * The text in "lifeos://capture?from=share&text=…", or null when the link isn't a share. `text` is last, and everything
 * after it counts, so an "&" the Shortcut didn't encode can't cut a link short.
 */
export function readShare(url: string | null | undefined): string | null {
  const m = /^[^?]*capture\/?\?(.*)$/s.exec(url ?? '');
  if (!m) return null;
  const query = m[1];
  const at = query.search(/(?:^|&)text=/);
  if (at < 0) return null;
  if (!/(?:^|&)from=share(?:&|$)/.test(query.slice(0, at))) return null;
  return decodeOnce(query.slice(query.indexOf('=', at) + 1));
}

let waiting: string | null = null;
/** Held from the moment the link arrives until the capture sheet opens. */
export const keepShared = (text: string) => { waiting = text; };
export const takeShared = () => { const t = waiting; waiting = null; return t; };
