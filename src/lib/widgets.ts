// The website has no home-screen widgets; the phones use widgets.native.ts.
export const widgetsSupported = false;
export function startWidgets(): void {}
export function refreshWidgets(_force = false): void {}
export function widgetsUpdatedAt(): number | null { return null; }
export function widgetsError(): string | null { return null; }
export function widgetsShared(): boolean | null { return null; }
export type AppGroupInfo = { declared: string; resolved: string; reachable: boolean; provisioned: string[] };
export function appGroupInfo(): AppGroupInfo | null { return null; }
