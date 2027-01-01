import { keepShared, readShare } from '@/lib/share';

/**
 * Links arriving from the phone pass through here first. Only a "Send to Buddy" share is changed: its text is set aside
 * (see lib/share.ts) and the link becomes a short one. Everything else goes on exactly as it came.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    const text = readShare(path);
    if (text === null) return path;
    keepShared(text);
    return `/capture?from=share&at=${Date.now()}`;
  } catch {
    return path;
  }
}
