// Run in the phone build workflows before `expo prebuild`: fixes this build's runtime version and points the app at
// its own update address on the website, https://<host>/ota/<platform>/<runtime>/manifest.json (see build-ota.mjs).
// Usage: node scripts/ota-config.mjs ios|android   (prints the runtime version; also sets RUNTIME_VERSION for later steps)
import fs from 'node:fs';
import { runtimeVersion } from './ota-runtime.mjs';

const platform = process.argv[2];
if (!['ios', 'android'].includes(platform)) throw new Error('Usage: node scripts/ota-config.mjs ios|android');
const { host } = JSON.parse(fs.readFileSync('ota.json', 'utf8'));
const rv = runtimeVersion(platform); // from the clean config, exactly as the website build computes it
const app = JSON.parse(fs.readFileSync('app.json', 'utf8'));
app.expo.runtimeVersion = rv;
app.expo.updates = { ...app.expo.updates, url: `https://${host}/ota/${platform}/${rv}/manifest.json` };
fs.writeFileSync('app.json', JSON.stringify(app, null, 2));
if (process.env.GITHUB_ENV) fs.appendFileSync(process.env.GITHUB_ENV, `RUNTIME_VERSION=${rv}\nOTA_MANIFEST=${app.expo.updates.url}\n`);
console.log(rv);
