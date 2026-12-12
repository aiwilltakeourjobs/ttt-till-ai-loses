// Vite config shared by every starter.
//
// In the template repo the game lives in starters/<engine>/ and scripts/dev.mjs
// or scripts/build.mjs set STARTER=<engine>. In a game repo (after
// `npm run new-game`) the game lives at the repo root and STARTER is unset.
//
// Every starter imports the CrazyGames layer as `import cg from '@cg'`, which
// always resolves to the one shared src/cg.js.

import { defineConfig } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const starter = process.env.STARTER;
const root = starter ? path.join(HERE, 'starters', starter) : HERE;

// Dev server only: the cover scene (src/scenes/Cover.js) POSTs its snapshot here and
// it is saved as covers/<name>.png; the video director (src/capture/Director.js) POSTs
// numbered frames to /__frame, saved as videos/frames/<set>/f00000.png (gitignored).
// Nothing of this is in the build.
const coverCapture = {
  name: 'cover-capture',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/__frame', (req, res) => {
      const q = new URL(req.url, 'http://local').searchParams;
      const set = q.get('set') || '', i = Number(q.get('i'));
      const dir = path.join(HERE, 'videos', 'frames', set);
      if (req.method !== 'POST' || !/^[a-z0-9-]+$/.test(set) || !(Number.isInteger(i) && i >= -1 && i < 100000)) {
        res.statusCode = 400;
        return res.end('POST /__frame?set=<a-z0-9->&i=<frame> (i=-1 clears the set)');
      }
      if (i === -1) {
        fs.rmSync(dir, { recursive: true, force: true });
        fs.mkdirSync(dir, { recursive: true });
        req.resume();
        return res.end('cleared');
      }
      const chunks = [];
      req.on('data', (c) => chunks.push(c));
      req.on('end', () => {
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `f${String(i).padStart(5, '0')}.png`), Buffer.concat(chunks));
        res.end('saved');
      });
    });
    server.middlewares.use('/__capture', (req, res) => {
      const name = new URL(req.url, 'http://local').searchParams.get('name') || '';
      if (req.method !== 'POST' || !/^[a-z0-9-]+\.png$/.test(name)) {
        res.statusCode = 400;
        return res.end('POST /__capture?name=<a-z0-9->.png');
      }
      const chunks = [];
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size > 30 * 1024 * 1024) req.destroy();
        else chunks.push(c);
      });
      req.on('end', () => {
        fs.mkdirSync(path.join(HERE, 'covers'), { recursive: true });
        fs.writeFileSync(path.join(HERE, 'covers', name), Buffer.concat(chunks));
        res.end('saved');
      });
    });
  },
};

export default defineConfig({
  plugins: [coverCapture],
  root,
  base: './', // relative URLs in the built index.html (CrazyGames requires relative paths)
  publicDir: 'public', // copied as-is: public/assets/x.png -> dist/assets/x.png
  resolve: {
    alias: [{ find: /^@cg$/, replacement: path.join(HERE, 'src/cg.js') }],
  },
  server: { host: '127.0.0.1', port: 8080 }, // 127.0.0.1 => SDK 'local' mode (demo ads)
  preview: { host: '127.0.0.1', port: 8080 },
  build: {
    outDir: path.join(HERE, 'dist'),
    emptyOutDir: true,
    assetsDir: 'bundle', // Vite's JS/CSS go to dist/bundle/, your files stay in dist/assets/
    chunkSizeWarningLimit: 2048, // Phaser alone is ~1.2 MB minified; that's expected
    sourcemap: false,
  },
});
