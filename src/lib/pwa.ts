// Home-screen web app (PWA) support: registers the Workbox service worker that `npm run build:web` writes to dist/sw.js.
// Web production builds only; Expo Go, native builds and the dev server never register it.
import { Platform } from 'react-native';

export function registerServiceWorker() {
  if (Platform.OS !== 'web' || __DEV__ || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  const sw = navigator.serviceWorker;
  // A page that was already controlled gets a new version when the new worker takes over (skipWaiting + clientsClaim).
  // Reload then, but not under the user's fingers: right away if the app is in the background, else on the next return.
  const hadController = !!sw.controller;
  let pending = false;
  sw.addEventListener('controllerchange', () => {
    if (!hadController) return; // first install: the page is already current
    if (document.visibilityState === 'hidden') location.reload();
    else pending = true;
  });
  const register = () => {
    sw.register('/sw.js').then((reg) => {
      // iOS keeps home-screen apps alive for days, so look for a new version each time the app comes back.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState !== 'visible') return;
        if (pending) location.reload();
        else void reg.update().catch(() => {});
      });
    }).catch(() => {});
  };
  // Register after load so the worker's precache download doesn't compete with the first paint.
  if (document.readyState === 'complete') register();
  else window.addEventListener('load', register);
}

/** Keeps the browser / home-screen status bar the colour of the page (light, dark or evening). */
export function setThemeColor(color: string) {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => {
    m.setAttribute('content', color);
    m.removeAttribute('media');
  });
}
