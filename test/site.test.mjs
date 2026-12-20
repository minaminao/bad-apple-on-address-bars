import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { site } from '../site.mjs';

test('Guest launch keeps six rows in flight and reserves the last row for playback',
  {skip:process.platform !== 'darwin'}, async () => {
    const files = await site('https://example.org/2x/');
    const source = files.get('windows.applescript');
    // Exercise just the pure handlers. Do not launch Chrome or run the commands.
    const helpers = ['siteRoot','launchLimit','rowURL','launchCommands','batchSlot','loadingRow','canCloseRow','stackLayout','stackFrames'].map(name =>
      source.slice(source.indexOf('on '+name+'('),source.indexOf('end '+name+'\n')+4+name.length));
    const script = `
      use framework "AppKit"
      use scripting additions
      property baseURL : ""
      property displayURL : ""
      property sessionID : "test"
      set baseURL to "https://example.org/2x/"
      set displayURL to my siteRoot(baseURL)
      if displayURL is not "https://example.org/" then error "hosted player"
      set rowFrames to my stackFrames(16, 44, 1696, 1200, 237)
      if (count rowFrames) is not 24 then error "frame count"
      if item 24 of rowFrames is not {16, 951, 1712, 1188} then error "bottom frame"
      set tightFrames to my stackFrames(0, 0, 1300, 1042, 237)
      if item 24 of tightFrames is not {0, 805, 1300, 1042} then error "tight layout"
      set tooShort to false
      try
          my stackFrames(0, 0, 1300, 1041, 237)
      on error msg
          set tooShort to msg starts with "The screen is too short"
      end try
      if not tooShort then error "minimum screen height"
      if my launchLimit(1, 1, 0) is not 1 or my launchLimit(24, 24, 0) is not 24 then error "single row"
      set output to my launchCommands("Test Browser", 1, 1)
      set launched to 1
      repeat with completed from 0 to 22
          set limitRow to my launchLimit(2, 23, completed)
          if limitRow > 23 or limitRow < launched then error "invalid launch range"
          if limitRow < 23 and limitRow - 1 - completed is not 6 then error "empty slot"
          if limitRow - 1 - completed > 6 then error "too many rows"
          if limitRow > launched then set output to output & my launchCommands("Test Browser", launched + 1, limitRow)
          set launched to limitRow
      end repeat
      set output to output & my launchCommands("Test Browser", 24, 24)
      if my batchSlot("Address Bars test 1 37", 1, 1) is not 1 then error "measurement"
      repeat with r from 23 to 2 by -1
          set pageTitle to "Address Bars test " & r
          if my batchSlot(pageTitle, 2, 23) is not (r - 1) then error "row mismatch"
          set rowNumber to my loadingRow(my rowURL(r), 2, 23)
          if rowNumber is not r then error "loading row mismatch"
          if item 2 of item rowNumber of rowFrames is not 100 + (r - 1) * 37 then error "row position"
      end repeat
      if my batchSlot("Address Bars test 20", 2, 7) is not 0 then error "ambiguous row"
      if my batchSlot("Address Bars other 2", 2, 7) is not 0 then error "wrong session"
      if my loadingRow(my rowURL(20), 2, 7) is not 0 then error "wrong batch"
      if my loadingRow(baseURL & "#session=other&row=2&compact=1", 2, 7) is not 0 then error "other session"
      if my loadingRow(baseURL & "#session=test&row=2", 2, 7) is not 0 then error "missing compact flag"
      repeat with r from 1 to 24
          set expectedURL to "https://example.org/2x/#session=test&row=" & r & "&compact=1"
          if r is 24 then set expectedURL to expectedURL & "&wait=1"
          if my rowURL(r) is not expectedURL then error "hosted launch URL"
          if my loadingRow(expectedURL, 1, 24) is not r then error "hosted row"
          if not my canCloseRow("Loading", expectedURL) then error "unready row"
      end repeat
      if my canCloseRow("Loading", baseURL & "#session=other&row=1&compact=1") then error "other launch"
      if my canCloseRow("Unrelated", displayURL & "#test") then error "unrelated page"
      if my canCloseRow("Address Bars test 2", "https://example.org/other") then error "navigated away"
      if not my canCloseRow("Address Bars test 2", displayURL & "#test") then error "ready row"
      if not my canCloseRow("STOP test", displayURL & "#test") then error "stopped row"
      set baseURL to "http://[::1]:4180/"
      set displayURL to my siteRoot(baseURL)
      if displayURL is not baseURL then error "loopback player"
      if my loadingRow(baseURL & "#session=test&row=2", 2, 7) is not 2 then error "root row"
      if not my canCloseRow("Loading", my rowURL(1)) then error "local launch"
      if my canCloseRow("Loading", baseURL & "#session=other&row=1") then error "other local launch"
      return output
      ${helpers.join('\n')}
    `;
    const lines = execFileSync('/usr/bin/osascript',['-'],{input:script,encoding:'utf8'}).trim().split(/\r?\n/);
    assert.equal(lines.length,24);
    lines.forEach((line,i) => {
      const gate = i === 23 ? '&wait=1' : '';
      assert.ok(line.includes("--guest --new-window 'https://example.org/2x/#session=test&row="+(i+1)+"&compact=1"+gate+"'"));
      assert.ok(line.endsWith(' &'));
    });
  });

test('rebuilding exports only release assets and preserves extra files outside dist', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'address-bars-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const base = 'https://example.org/2x/';
  const files = await site(base);
  for (const name of ['play.mjs', 'site.mjs', ...files.keys()]) {
    const source = name === 'index.html' ? 'player.html' : name;
    await copyFile(new URL('../' + source, import.meta.url), join(dir, source));
  }
  const build = () => execFileSync(process.execPath, ['play.mjs', '--build', base], { cwd: dir });
  build();
  const dist = join(dir, 'dist');
  await mkdir(join(dist, 'old'));
  await writeFile(join(dist, 'old/notes.txt'), 'keep');
  await writeFile(join(dist, '.env'), 'keep');
  await rm(join(dist, 'index.html'));
  await symlink('../player.html', join(dist, 'index.html'));
  build();
  build();
  const backups = (await readdir(dir)).filter(name => name.startsWith('dist-backup-'));
  assert.equal(backups.length, 1);
  for (const name of ['old/notes.txt', '.env']) {
    assert.equal(await readFile(join(dir, backups[0], name), 'utf8'), 'keep');
  }
  const entries = await readdir(dist, { withFileTypes: true });
  assert.ok(entries.every(entry => entry.isFile()));
  assert.deepEqual(entries.map(entry => entry.name).sort(), [...files.keys()].sort());
  for (const [name, body] of files) assert.deepEqual(await readFile(join(dist, name)), Buffer.from(body));
});

test('the checkout and README point to the same hosted launcher', async () => {
  const script = await readFile(new URL('../run.sh', import.meta.url), 'utf8');
  const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
  const base = 'https://bad.jerky.dev/2x/';
  assert.ok(script.includes('base=${1:-' + base + '}'));
  assert.ok(readme.includes('curl -fsSL ' + base + 'run.sh | sh'));
  execFileSync('/bin/sh', ['-n'], { input: script });
});

test('the hosted player uses the local files and only changes the launcher URL', async () => {
  const local = await site('http://[::1]:4180/');
  const base = 'https://example.org/2x/';
  const remote = await site(base);
  assert.deepEqual([...remote.keys()].sort(), ['grid.bin', 'index.html', 'player.mjs', 'rows.mjs', 'run.sh', 'windows.applescript', 'youtube.mjs']);
  for (const [name, body] of remote) {
    if (name !== 'run.sh') assert.deepEqual(body, local.get(name));
    else {
      assert.equal(body, local.get(name).replace('http://[::1]:4180/', base));
      assert.ok(body.includes("base='" + base + "'"));
      assert.ok(!body.includes('bad.jerky.dev'));
      execFileSync('/bin/sh', ['-n'], { input: body });
    }
  }
  assert.match(remote.get('index.html'), /src="\.\/player\.mjs"/);
  assert.doesNotMatch(remote.get('index.html'), /CHOOSE VIDEO|type="file"/);
  assert.ok(Buffer.isBuffer(remote.get('grid.bin')));
});

test('the launcher only embeds a plain HTTPS or loopback directory URL', async () => {
  for (const url of ['http://example.org/', 'http://[::]/', 'http://[::2]:4180/', 'file:///tmp/', 'https://user@example.org/',
    'https://example.org/a?b/', 'https://example.org/2x', "https://example.org/a'b/"]) {
    await assert.rejects(site(url));
  }
});
