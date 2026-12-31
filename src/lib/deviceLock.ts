// The website has no app lock: the browser and the sign-in guard it.
export const lockSupported = false;
export type Unlock = 'ok' | 'no' | 'open';
/** Whether this phone has a passcode, face or finger to check against. */
export async function canLock(): Promise<boolean> { return false; }
export async function unlock(_why: string): Promise<Unlock> { return 'open'; }
