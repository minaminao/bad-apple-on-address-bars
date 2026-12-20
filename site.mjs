import { readFile } from 'node:fs/promises';

// Serve the same player from a loopback server or an HTTPS directory.
export async function site(url) {
  const base = new URL(url);
  const local = ['[::1]', '127.0.0.1', 'localhost'].includes(base.hostname);
  if (!(base.protocol === 'https:' || (local && base.protocol === 'http:')) ||
      base.username || base.password || (!local && !/^[a-z0-9.-]+$/i.test(base.hostname)) ||
      !/^\/[a-zA-Z0-9._~/-]*$/.test(base.pathname) ||
      !base.href.endsWith('/') || base.search || base.hash) {
    throw new Error('Expected an HTTPS or localhost directory URL ending in /');
  }

  const files = new Map();
  for (const name of ['player.html', 'player.mjs', 'rows.mjs', 'youtube.mjs', 'grid.bin', 'windows.applescript', 'run.sh']) {
    let body = await readFile(new URL(name, import.meta.url), name === 'grid.bin' ? null : 'utf8');
    if (name === 'run.sh') {
      // Pin the downloaded script to the same directory as its player.
      const assignment = /^  base=.+$/m;
      if (!assignment.test(body)) throw new Error('Missing launcher URL');
      body = body.replace(assignment, "  base='" + base.href + "'");
    }
    files.set(name === 'player.html' ? 'index.html' : name, body);
  }
  return files;
}
