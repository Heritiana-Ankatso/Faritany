import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { defineConfig } from 'vite';

const answers = new URL('answers.jsonl', import.meta.url);

// A local tool: it listens on this computer only and keeps the answers beside itself.
export default defineConfig({
  root: import.meta.dirname,
  server: { host: '127.0.0.1', port: 5198, strictPort: true, fs: { allow: ['../..'] } },
  plugins: [{
    name: 'answers',
    configureServer(server) {
      // Which cards already have an answer, so that the page can show what is left.
      server.middlewares.use('/answered', (req, res) => {
        if (!/^(127\.0\.0\.1|localhost):5198$/.test(req.headers.host ?? '')) return void res.writeHead(403).end();
        const done = existsSync(answers)
          ? readFileSync(answers, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l).card).filter(Boolean)
          : [];
        res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify([...new Set(done)]));
      });
      server.middlewares.use('/answer', (req, res) => {
        // Only the app's own page may write: a JSON POST from this address.
        const ours = /^(127\.0\.0\.1|localhost):5198$/.test(req.headers.host ?? '');
        if (!ours || req.method !== 'POST' || req.headers['content-type'] !== 'application/json') {
          res.writeHead(403).end();
          return;
        }
        let body = '';
        req.on('data', (d) => { body += d; if (body.length > 1e5) req.destroy(); });
        req.on('end', () => {
          try {
            appendFileSync(answers, JSON.stringify({ at: new Date().toISOString(), ...JSON.parse(body) }) + '\n');
            res.writeHead(204).end();
          } catch {
            res.writeHead(400).end();
          }
        });
      });
    },
  }],
});
