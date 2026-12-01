// The phone apps' "runtime version": a fingerprint of everything native (modules, config plugins, native config).
// An over-the-air update only goes to builds with the same runtime version, so a JS update can never reach an app
// that lacks a native module it needs. Shared by the Vercel update build and the phone build workflows.
import { execFileSync } from 'node:child_process';

export function runtimeVersion(platform) {
  const out = execFileSync('npx', ['expo-updates', 'runtimeversion:resolve', '--platform', platform], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  const line = out.trim().split('\n').pop();
  const rv = JSON.parse(line).runtimeVersion;
  if (!/^[0-9a-f]{20,}$/.test(rv)) throw new Error(`Unexpected runtime version for ${platform}: ${rv}`);
  return rv;
}
