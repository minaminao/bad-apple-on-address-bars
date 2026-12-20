import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import { readGrid } from '../rows.mjs';
import { syncedFrame } from '../youtube.mjs';

function installGlobals(t, context) {
  for (const [name, value] of Object.entries(context)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else delete globalThis[name];
    });
    globalThis[name] = value;
  }
}

test('a guest window writes only its own row and skips unchanged cells', async t => {
  const writes = [];
  let channel;
  installGlobals(t, {
    location: { hash: '#session=test&row=2&compact=1' },
    window: { addEventListener() {} },
    document: {},
    history: { replaceState(_state, _title, value) { writes.push(value); } },
    BroadcastChannel: class {
      constructor() { channel = this; }
      addEventListener() {}
    }
  });
  await import('../player.mjs?row=2');
  const black = '⬛'.repeat(59);
  const white = '⬜'.repeat(59);
  channel.onmessage({ data: [white, black] });
  channel.onmessage({ data: [white, white] });
  channel.onmessage({ data: [black, white] });
  assert.deepEqual(writes, ['/#' + black, '/#' + white]);
});

test('every grid transition leads the source by 50 ms without skipping frame zero', () => {
  assert.equal(syncedFrame(0,15),0);
  for (let frame=1;frame<=3286;frame++) {
    const change = frame / 15 - 0.050;
    assert.equal(syncedFrame(change - 0.0001,15),frame-1);
    assert.equal(syncedFrame(change,15),frame);
  }
});

for (const compact of [false, true]) test(`the front window waits for 23 peers and plays with ${compact ? 'a root URL' : 'the original path'}`, async t => {
  const bytes = await readFile(new URL('../grid.bin', import.meta.url));
  const grid = readGrid(bytes);
  const elements = {};
  let channel, frame, video, visible, hash, slowLoad, keydown, hashchange;
  let plays = 0;
  let fetches = 0;
  let now = 0;
  const messages = [];
  const context = {
    performance: { now: () => now },
    location: { hash: '#session=example&row=24&wait=1'+(compact?'&compact=1':''), origin: 'http://[::1]:4180' },
    history: { replaceState(_state, _title, value) { hash = value; } },
    window: {
      addEventListener(type, callback) {
        if (type === 'keydown') keydown = callback;
        if (type === 'hashchange') hashchange = callback;
      },
      YT: {
        PlayerState: { PLAYING: 1, ENDED: 0 },
        Player: class {
          constructor(id, {events,videoId}) {
            assert.equal(id, 'youtube');
            assert.equal(videoId, 'i41KoE0iMYU');
            video = this;
            this.events = events;
            this.time = 0;
          }
          getIframe() { return {}; }
          getCurrentTime() { return this.time; }
          getPlaybackRate() { return 1; }
          getDuration() { return 225; }
          isMuted() { return false; }
          unMute() { this.audio = true; }
          playVideo() { plays++; }
          seekTo(seconds) { this.time = seconds; }
          destroy() { this.destroyed = true; }
        }
      }
    },
    document: {
      documentElement: { lang: 'en' },
      body: {}, addEventListener() {}, removeEventListener() {},
      querySelector() { return {}; },
      createElement() { return {getContext: () => ({measureText: word => ({width: word.length * 9})})}; },
      getElementById(id) {
        return elements[id] ??= {
          hidden: ['original', 'silent'].includes(id),
          style: {setProperty(key, value) { this[key] = value; }},
          setAttribute(key, value) { this[key] = value; },
          classList:{toggle(){}}, click() { this.onclick(); }
        };
      }
    },
    BroadcastChannel: class {
      constructor() { channel = this; }
      postMessage(data) { messages.push(data); }
      addEventListener() {}
    },
    IntersectionObserver: class {
      constructor(callback) { visible = callback; }
      observe() {}
      disconnect() {}
    },
    async fetch(path) {
      assert.equal(path.href, new URL('../grid.bin',import.meta.url).href);
      fetches++;
      return {ok:true, arrayBuffer:async () => bytes};
    },
    requestAnimationFrame(callback) { frame = callback; },
    setTimeout(callback, ms) {
      if (ms === 10000) slowLoad = callback;
    }
  };
  installGlobals(t, context);
  await import('../player.mjs?compact='+compact);
  const prefix=compact ? '/#' : '#';
  assert.equal(hash,prefix+'⬛'.repeat(59));
  assert.equal(messages[0], 'ready?');
  for (let data=1;data<23;data++) channel.onmessage({data});
  channel.onmessage({data:1});
  const signalLayout = () => {
    context.location.hash = '#' + encodeURIComponent('⬛'.repeat(60));
    hashchange();
  };
  if (compact) signalLayout();
  assert.equal(fetches,0);
  channel.onmessage({data:23});
  if (!compact) {
    context.location.hash = '#unrelated';
    hashchange();
    assert.equal(fetches,0);
    signalLayout();
  }
  signalLayout();
  channel.onmessage({data:23});
  await setImmediate();
  assert.equal(fetches,1);
  slowLoad();
  assert.equal(elements.syncStatus.textContent,'YouTube is taking a while to load.');
  assert.equal(elements.silent.hidden,false);
  video.events.onReady();
  assert.equal(elements.silent.hidden,true);
  assert.equal(plays,0);
  assert.equal(elements.elapsed.textContent,'0:00');
  assert.equal(elements.duration.textContent,'3:45');
  visible([{intersectionRatio:1}]);
  assert.equal(plays,1);
  assert.equal(video.audio,true);
  video.events.onAutoplayBlocked();
  assert.equal(elements.syncStatus.textContent,'Click PLAY to start.');
  assert.equal(elements.toggle.textContent,'PLAY');
  elements.toggle.click();
  assert.equal(plays,2);
  video.events.onStateChange({data:1});
  assert.equal(elements.toggle.textContent,'PAUSE');
  assert.equal(elements.silent.hidden,true);
  const pressH = () => keydown({key:'h', code:'KeyH', preventDefault() {}});
  pressH();
  assert.equal(elements.buttons.hidden,true);
  assert.equal(elements.original.hidden,false);
  assert.equal(document.body.ondblclick,undefined);
  keydown({key:'h', code:'KeyH', repeat:true});
  assert.equal(elements.buttons.hidden,true);
  channel.onmessage({data:'hide'});
  assert.equal(elements.buttons.hidden,false);
  video.events.onStateChange({data:2});
  video.time = 14.749;
  frame();
  assert.deepEqual(messages.at(-1),grid.rows(221));
  video.time = 14.750;
  frame();
  assert.deepEqual(messages.at(-1),grid.rows(222));
  assert.equal(elements.progress.value,14.750);
  assert.equal(elements.elapsed.textContent,'0:14');
  elements.progress.value = '18';
  elements.progress.oninput();
  assert.equal(elements.progress.style['--value'],'8%');
  assert.equal(elements.progress['aria-valuetext'],'0:18 of 3:45');
  frame();
  assert.deepEqual(messages.at(-1),grid.rows(270));
  assert.equal(hash,prefix+grid.rows(270).at(-1));
  video.time = grid.duration - 0.050;
  frame();
  assert.match(messages.at(-1)[22],/minaminao/);
  video.time = 0;
  frame();
  assert.deepEqual(messages.at(-1),grid.rows(0));
  // Fail while playing, including a frame advanced by the YouTube offset.
  video.time = compact ? 120.05 : 0;
  video.events.onStateChange({data:1});
  frame();
  const expectedTime = compact ? '2:00' : '0:00';
  const expectedFrame = compact ? 1801 : 0;
  assert.deepEqual(messages.at(-1),grid.rows(expectedFrame));
  pressH();
  video.events.onError({data:100});
  assert.equal(elements.syncStatus.textContent,'YouTube playback failed (error 100). You can play without audio.');
  now += 5000;
  frame();
  assert.equal(elements.elapsed.textContent,expectedTime);
  assert.deepEqual(messages.at(-1),grid.rows(expectedFrame));
  assert.equal(elements.buttons.hidden,false);
  assert.equal(elements.silent.hidden,false);
  elements.silent.click();
  frame();
  assert.equal(elements.elapsed.textContent,expectedTime);
  assert.deepEqual(messages.at(-1),grid.rows(expectedFrame));
  now += 1000;
  frame();
  assert.deepEqual(messages.at(-1),grid.rows(expectedFrame+15));
  assert.equal(elements.elapsed.textContent,compact ? '2:01' : '0:01');
  assert.equal(elements.silent.hidden,true);
  assert.equal(video.destroyed,true);
  assert.equal(elements.original.hidden,true);
  elements.toggle.click();
  elements.progress.value = '14.750';
  elements.progress.oninput();
  frame();
  assert.deepEqual(messages.at(-1),grid.rows(221));
  elements.progress.value = '60';
  elements.progress.oninput();
  frame();
  assert.deepEqual(messages.at(-1),grid.rows(900));
  assert.equal(elements.elapsed.textContent,'1:00');
});
