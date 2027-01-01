// A pretend Google Drive upload address for the iPhone simulator check and the tests: keeps what it is sent, slowly,
// answers "308, I have this much" like the real one, and ignores bytes it already has.
//   node scripts/pretend-google.mjs [port] [bytes per second]     GET /state says how it is going
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';

export function pretendGoogle({ perSecond = Infinity, log = () => {}, trouble = () => null } = {}) {
  const s = { got: 0, total: 0, requests: [], done: false, hash: '' };
  const sum = createHash('sha256');
  let n = 0;
  const server = createServer((req, res) => {
    if (req.url === '/state') { res.end(JSON.stringify(s)); return; }
    const range = String(req.headers['content-range'] ?? '');
    s.requests.push(range);
    const t = trouble(n++, range);
    const answer = () => {
      if (typeof t === 'number') { res.writeHead(t).end('{}'); return; }
      if (s.total && s.got >= s.total) {
        if (!s.done) { s.done = true; s.hash = sum.digest('hex'); log(`all ${s.got} bytes are here`); }
        res.writeHead(200, { 'content-type': 'application/json' }).end('{"id":"D1"}');
      } else res.writeHead(308, s.got ? { range: `bytes=0-${s.got - 1}` } : {}).end();
    };
    const m = /^bytes (\d+)-(\d+)\/(\d+)$/.exec(range);
    if (!m || typeof t === 'number') { req.resume().on('end', answer); return; }
    s.total = Number(m[3]);
    let at = Number(m[1]);
    if (at > s.got) { res.writeHead(400).end('gap'); return; }
    log(`a request for ${range}`);
    req.on('data', (d) => {
      const fresh = d.subarray(Math.max(0, s.got - at));
      at += d.length;
      if (fresh.length) { sum.update(fresh); s.got += fresh.length; }
      if (typeof t === 'object' && t && s.got >= t.dropAt) { req.socket.destroy(); return; }
      if (perSecond !== Infinity) { req.pause(); setTimeout(() => req.resume(), (d.length / perSecond) * 1000); }
    });
    req.on('end', answer);
    req.on('error', () => log(`cut off at ${s.got}`));
  });
  server.requestTimeout = 0;
  return { server, state: s };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.argv[2] ?? 8199);
  const { server, state } = pretendGoogle({ perSecond: Number(process.argv[3] ?? 1024 * 1024), log: (t) => console.log(new Date().toISOString(), t) });
  server.listen(port, () => console.log(`pretend Google on ${port}`));
  setInterval(() => { if (state.total && !state.done) console.log(new Date().toISOString(), 'has', state.got); }, 5000);
}
