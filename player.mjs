import { columns, rows, fps, readGrid, creditRows } from './rows.mjs';
import { createPlayer } from './youtube.mjs';

const params = new URLSearchParams(location.hash.slice(1));
const session = params.get('session');
const row = Number(params.get('row'));
const fragment = params.get('compact') === '1' ? '/#' : '#';
const $ = id => document.getElementById(id);
if (!session || !Number.isInteger(row) || row < 1 || row > rows) {
  $('hint').hidden = false;
} else {
  join(new BroadcastChannel(session));
}

function join(channel) {
  let previous = '';
  let stopped = false;
  function display(line) {
    if (line === previous) return;
    history.replaceState(null, '', fragment + line);
    previous = line;
  }
  function stop() {
    stopped = true;
    document.title = 'STOP ' + session;
  }
  function exit() {
    channel.postMessage('stop');
    stop();
  }
  function handleShortcut(action) {
    if (action === 'toggle') $('toggle').click();
    if (action === 'hide') $('buttons').hidden = !$('buttons').hidden;
  }

  display('⬛'.repeat(columns));
  const title = 'Address Bars ' + session + ' ' + row;
  document.title = row === 1 ? title + ' ' + (outerHeight - innerHeight) : title;
  channel.addEventListener('message', ({ data }) => {
    if (data === 'stop') stop();
  });
  window.addEventListener('pagehide', exit, { once: true });
  window.addEventListener('keydown', event => {
    if (event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key === 'Escape') exit();
    if (event.code === 'Space' || event.key.toLowerCase() === 'h') {
      event.preventDefault();
      const action = event.code === 'Space' ? 'toggle' : 'hide';
      if (row === rows) handleShortcut(action);
      else channel.postMessage(action);
    }
  });

  if (row !== rows) {
    channel.onmessage = ({ data }) => {
      if (data === 'ready?') channel.postMessage(row);
      if (Array.isArray(data)) display(data[row - 1]);
    };
    return;
  }
  // The front tab waits for both the other pages and the native window layout.
  document.querySelector('main').hidden = false;
  $('exit').onclick = exit;
  const ready = new Set([row]);
  let placed = params.get('wait') !== '1';
  let started = false;
  function tryStart() {
    if (started || stopped || !placed || ready.size !== rows) return;
    started = true;
    start(lines => {
      channel.postMessage(lines);
      display(lines.at(-1));
    }, () => stopped).catch(() => {
      $('syncStatus').textContent = 'Couldn’t load the animation. Press Esc and run the launcher again.';
    });
  }
  if (!placed) {
    // AppleScript appends a black cell once the stack has been checked.
    window.addEventListener('hashchange', () => {
      if (placed || stopped || location.hash !== '#' + encodeURIComponent('⬛'.repeat(columns + 1))) return;
      history.replaceState(null, '', fragment + previous);
      placed = true;
      tryStart();
    });
  }
  channel.onmessage = ({ data }) => {
    if (typeof data === 'string') return handleShortcut(data);
    if (!Number.isInteger(data) || data < 1 || data >= rows || ready.has(data)) return;
    ready.add(data);
    tryStart();
  };
  channel.postMessage('ready?');
  setTimeout(() => {
    if (started || stopped) return;
    if (ready.size < rows) $('syncStatus').textContent = ready.size + ' of ' + rows + ' windows connected. Press Esc and run the launcher again.';
    else if (!placed) $('syncStatus').textContent = 'Couldn’t verify the window layout. Press Esc and run the launcher again.';
  }, 5000);
}

function timestamp(seconds) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
}

async function start(publish, isStopped) {
  const response = await fetch(new URL('./grid.bin', import.meta.url));
  if (!response.ok) throw Error('Grid unavailable');
  const grid = readGrid(new Uint8Array(await response.arrayBuffer()));
  if (isStopped()) return;
  const pen = document.createElement('canvas').getContext('2d');
  pen.font = '15px system-ui';
  const credits = creditRows(word => pen.measureText(word).width);
  const progress = $('progress');
  const toggle = $('toggle');
  const elapsed = $('elapsed');
  const duration = $('duration');
  let lastFrame = -1;
  // The media clock returns zero after an error. Keep the last displayed position.
  let position = 0;
  function currentTime() {
    if (player.ready) position = player.time;
    return position;
  }
  function showTime(seconds) {
    const total = player.duration;
    const time = Math.min(seconds, total);
    progress.max = total;
    progress.value = time;
    progress.style.setProperty('--value', 100 * time / total + '%');
    const current = timestamp(time);
    const end = timestamp(total);
    if (elapsed.textContent !== current || duration.textContent !== end) {
      elapsed.textContent = current;
      duration.textContent = end;
      progress.setAttribute('aria-valuetext', current + ' of ' + end);
    }
  }
  function update() {
    toggle.disabled = progress.disabled = !player.ready;
    const time = currentTime();
    toggle.textContent = player.paused ? (time > 0 ? 'RESUME' : 'PLAY') : 'PAUSE';
    toggle.classList.toggle('paused', player.paused);
    if (player.ready) $('silent').hidden = true;
    showTime(time);
  }
  let player = createPlayer(grid, {
    changed: update,
    unavailable() { $('buttons').hidden = $('silent').hidden = false; }
  });
  toggle.onclick = () => {
    player.toggle();
  };
  progress.oninput = () => {
    const time = Number(progress.value);
    position = time;
    player.seek(time);
    showTime(time);
  };
  $('silent').onclick = () => {
    // Preserve the visible frame when dropping the YouTube timing offset.
    const resumeAt = Math.max(position, player.frameAt(position, fps) / fps);
    player.destroy();
    $('original').hidden = $('syncStatus').hidden = true;
    player = silentPlayer(grid.duration + 6, update);
    player.seek(resumeAt);
    update();
  };
  player.start();

  function render() {
    if (isStopped()) return;
    const seconds = currentTime();
    const frame = player.frameAt(seconds, fps);
    if (frame !== lastFrame) {
      publish(frame / fps >= grid.duration ? credits : grid.rows(frame));
      showTime(seconds);
      lastFrame = frame;
    }
    requestAnimationFrame(render);
  }
  render();
}

// The saved grid also works when the original player is unreachable.
function silentPlayer(duration, changed) {
  const now = () => performance.now() / 1000;
  let start = now();
  let frozen = null;
  return {
    ready: true, duration,
    frameAt(seconds, rate) { return Math.floor(seconds * rate + 1e-7); },
    get paused() { return frozen !== null; },
    get time() { return frozen ?? (now() - start) % duration; },
    seek(seconds) {
      if (this.paused) frozen = seconds;
      else start = now() - seconds;
    },
    toggle() {
      if (this.paused) {
        start = now() - frozen;
        frozen = null;
      } else frozen = this.time;
      changed();
    }
  };
}
