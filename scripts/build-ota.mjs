// Builds the over-the-air update for the phone apps into dist/ota, served by Vercel next to the website
// (no Expo account or update service). For each platform: export the JS bundle and assets, compute the runtime
// version, and write an Expo Updates v1 manifest (docs.expo.dev/technical-specs/expo-updates-1) at
// dist/ota/<platform>/<runtime>/manifest.json; vercel.json adds the protocol headers.
// Run after `npm run build:web` (so the service worker doesn't precache these files).
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { runtimeVersion } from './ota-runtime.mjs';

const OUT = 'dist/ota';
const TMP = '.ota-export';
const host = process.env.VERCEL_PROJECT_PRODUCTION_URL || JSON.parse(fs.readFileSync('ota.json', 'utf8')).host;
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', json: 'application/json', mp3: 'audio/mpeg', wav: 'audio/wav' };

if (!process.env.EXPO_PUBLIC_SUPABASE_URL) {
  console.warn('build-ota: EXPO_PUBLIC_SUPABASE_URL is not set; skipping the phone update (an update without it would break sync).');
  process.exit(0);
}

const run = (cmd, args) => execFileSync('npx', [cmd, ...args], { stdio: 'inherit' });
fs.rmSync(TMP, { recursive: true, force: true });
run('expo', ['export', '--platform', 'ios', '--platform', 'android', '--output-dir', TMP]);
const meta = JSON.parse(fs.readFileSync(path.join(TMP, 'metadata.json'), 'utf8'));
const expoClient = JSON.parse(execFileSync('npx', ['expo', 'config', '--json', '--type', 'public'], { encoding: 'utf8' }));

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('base64url');
const md5 = (buf) => crypto.createHash('md5').update(buf).digest('hex');
const uuidFrom = (s) => {
  const h = crypto.createHash('sha256').update(s).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-${((parseInt(h[16], 16) & 3) | 8).toString(16)}${h.slice(17, 20)}-${h.slice(20, 32)}`;
};

const index = { createdAt: new Date().toISOString(), version: expoClient.version, platforms: {} };
for (const platform of ['ios', 'android']) {
  const fm = meta.fileMetadata[platform];
  const rv = runtimeVersion(platform);
  const base = `${OUT}/${platform}/${rv}`;
  const urlOf = (rel) => `https://${host}/ota/${platform}/${rv}/${rel}`;
  const copy = (rel) => {
    const buf = fs.readFileSync(path.join(TMP, rel));
    fs.mkdirSync(path.dirname(path.join(base, rel)), { recursive: true });
    fs.writeFileSync(path.join(base, rel), buf);
    return buf;
  };
  const bundle = copy(fm.bundle);
  const assets = fm.assets.map((a) => {
    const buf = copy(a.path);
    return { hash: sha256(buf), key: md5(buf), contentType: MIME[a.ext] ?? 'application/octet-stream', fileExtension: `.${a.ext}`, url: urlOf(a.path) };
  });
  const manifest = {
    id: uuidFrom(`${platform}:${rv}:${sha256(bundle)}`),
    createdAt: index.createdAt,
    runtimeVersion: rv,
    launchAsset: { hash: sha256(bundle), key: md5(bundle), contentType: 'application/javascript', fileExtension: '.bundle', url: urlOf(fm.bundle) },
    assets,
    metadata: {},
    extra: { expoClient },
  };
  fs.writeFileSync(path.join(base, 'manifest.json'), JSON.stringify(manifest));
  index.platforms[platform] = { runtimeVersion: rv, id: manifest.id, assets: assets.length, bundleBytes: bundle.length };
  console.log(`build-ota: ${platform} runtime ${rv}, ${assets.length} assets, bundle ${(bundle.length / 1e6).toFixed(1)} MB`);
}
fs.writeFileSync(`${OUT}/index.json`, JSON.stringify(index, null, 2));
fs.rmSync(TMP, { recursive: true, force: true });
