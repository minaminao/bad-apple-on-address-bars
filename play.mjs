import { spawn } from 'node:child_process';
import { lstat, mkdir, mkdtemp, readdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { site } from './site.mjs';

const [mode, url] = process.argv.slice(2);
if (mode === '--build' && url) {
  const files = await site(url);
  const output = fileURLToPath(new URL('./dist', import.meta.url));
  await mkdir(output, { recursive: true });
  if (!(await lstat(output)).isDirectory()) throw Error('Expected dist to be a directory, not a link');
  // Keep unrecognized files outside the upload directory without deleting them.
  let backup;
  for (const name of await readdir(output)) {
    const path = join(output, name);
    const info = await lstat(path);
    if (files.has(name) && info.isFile() && info.nlink === 1) continue;
    backup ??= await mkdtemp(output + '-backup-');
    await rename(path, join(backup, name));
  }
  if (backup) console.log('Moved extra files to ' + backup);
  for (const [name, body] of files) await writeFile(join(output, name), body);
  console.log('Upload dist/ to ' + url);
} else if (mode === '--serve' || (!mode && process.platform === 'darwin')) {
  await serve(mode === '--serve');
} else {
  console.error('Use node play.mjs on macOS, --serve to preview, or --build https://example.org/2x/ to export.');
  process.exitCode = 1;
}

async function serve(preview) {
  const server = createServer();
  await new Promise(resolve => server.listen(preview ? 4180 : 0, '::1', resolve));
  const host = '[::1]:' + server.address().port;
  const base = 'http://' + host + '/';
  const files = await site(base);
  server.on('request', (req, res) => {
    if (req.headers.host !== host) return res.writeHead(403).end();
    const name = req.url.slice(1).split('?')[0] || 'index.html';
    if (!files.has(name) || req.method !== 'GET') return res.writeHead(404).end();
    const type = name.endsWith('.mjs') ? 'text/javascript' : name.endsWith('.html') ? 'text/html' : 'text/plain';
    const contentType = name === 'grid.bin' ? 'application/octet-stream' : type + '; charset=utf-8';
    res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' });
    res.end(files.get(name));
  });
  if (preview) return console.log('Preview: ' + base + 'run.sh');

  const launcher = fileURLToPath(new URL('run.sh', import.meta.url));
  const child = spawn('/bin/sh', [launcher, base], { stdio: 'inherit', detached: true });
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
    process.on(signal, () => child.kill(signal));
  }
  child.on('close', code => {
    server.close();
    server.closeAllConnections?.();
    process.exitCode = code ?? 1;
  });
}
