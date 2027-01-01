// The simulator check's made-up file (simUpload.native.ts): byte i is (i * 31 + (i >> 12)) & 255, which the check works out
// again by itself. Copied in blocks of 4096, because one byte at a time is 60 million steps on a busy machine.
const BLOCK = 4096;

export function simBytes(size: number): Uint8Array {
  // i * 31 repeats every 256 bytes, and adding 1 to it is the same as starting 223 bytes further (31 * 223 = 1, mod 256).
  const pattern = new Uint8Array(BLOCK + 256);
  for (let i = 0; i < pattern.length; i += 1) pattern[i] = (i * 31) & 255;
  const out = new Uint8Array(size);
  for (let at = 0, k = 0; at < size; at += BLOCK, k += 1) {
    const from = (k * 223) & 255;
    out.set(pattern.subarray(from, from + Math.min(BLOCK, size - at)), at);
  }
  return out;
}
