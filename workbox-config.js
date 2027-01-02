// Service worker for the home-screen web app: precaches the whole web export so Buddy opens offline.
// Generated into dist/sw.js by `npm run build:web` (after `expo export`). Registered in src/lib/pwa.ts.
module.exports = {
  globDirectory: 'dist/',
  globPatterns: ['**/*.{html,js,css,ttf,otf,woff,woff2,png,jpg,svg,ico,json}'],
  // Workbox skips node_modules by default, but Expo puts the fonts (Inter, Newsreader, Ionicons) under dist/assets/node_modules.
  globIgnores: ['sw.js', 'workbox-*.js', 'metadata.json'],
  swDest: 'dist/sw.js',
  // The app bundle is one large JS file.
  maximumFileSizeToCacheInBytes: 10 * 1024 * 1024,
  // Expo already puts a content hash in these file names.
  dontCacheBustURLsMatching: /\/_expo\/static\/|\/assets\/.*\.[0-9a-f]{8,}\./,
  // Single-page app: every navigation gets the cached index.html.
  navigateFallback: '/index.html',
  // …except the plain pages: where phones land after Google's sign-in, and the three pages Google's sign-in screen links to.
  // "Allow Claude?" needs the internet anyway, so it always comes fresh (v1.84.0).
  navigateFallbackDenylist: [/^\/(drive-done|about|privacy|terms)\.html/, /^\/oauth\//],
  cleanupOutdatedCaches: true,
  // New versions take over at once; src/lib/pwa.ts reloads the page the next time it comes back to the foreground.
  skipWaiting: true,
  clientsClaim: true,
  sourcemap: false,
};
