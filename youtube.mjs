const videoId='i41KoE0iMYU';

// Matching frames appear about 50 ms earlier in the official upload than
// in the source of the grid. Only advance the grid, never the player clock.
export function syncedFrame(seconds, fps) {
  return Math.floor((seconds + 0.050) * fps + 1e-7);
}

// The iframe can report the same timestamp on several consecutive ticks.
// Interpolate only while playing, and re-anchor on a seek or a real drift.
function playbackClock() {
  let anchor, previous, lastUpdate, speed;
  return (seconds,rate,now)=>{
    if (!rate || speed!==rate) {
      anchor=seconds-now*rate;
      lastUpdate=now;
      speed=rate;
    }
    if (seconds!==previous) {
      if (seconds<previous || Math.abs(anchor+now*rate-seconds)>0.075) anchor=seconds-now*rate;
      lastUpdate=now;
      previous=seconds;
    }
    return anchor+Math.min(now,lastUpdate+1.1)*rate;
  };
}

function loadAPI() {
  return new Promise((resolve,reject)=>{
    if (window.YT?.Player) return resolve(window.YT);
    window.onYouTubeIframeAPIReady=()=>resolve(window.YT);
    const script=document.createElement('script');
    script.src='https://www.youtube.com/iframe_api';
    script.onerror=reject;
    document.head.append(script);
  });
}

export function createPlayer(grid, { changed, unavailable }) {
  const box=document.getElementById('original');
  const status=document.getElementById('syncStatus');
  function notice(text) {
    status.textContent=text;
    status.hidden=!text;
  }
  box.hidden=false;
  const clock=playbackClock();
  let player,ready=false,playing=false,failed=false,blocked=false;
  let visible=false,auto=true;
  let pendingSeek=null;
  function fail(code) {
    if (failed) return;
    failed=true;
    ready=playing=false;
    notice('YouTube playback failed'+(code?' (error '+code+')':'')+'. You can play without audio.');
    changed();
    unavailable();
  }
  function startIfVisible() {
    if (auto && ready && visible && !document.hidden) {
      auto=false;
      player.playVideo();
    }
  }
  const observer=new IntersectionObserver(([entry])=>{
    visible=entry.intersectionRatio>0.5;
    startIfVisible();
  },{threshold:[0,0.5,1]});
  observer.observe(box);
  document.addEventListener('visibilitychange',startIfVisible);
  const timeout=setTimeout(()=>{
    if (!ready && !failed) {
      notice('YouTube is taking a while to load.');
      unavailable();
    }
  },10000);

  function start() {
    loadAPI().then(YT=>{
      if (failed) return;
      player=new YT.Player('youtube',{
        width:'100%',height:'100%',videoId,
        playerVars:{origin:location.origin,playsinline:1,rel:0},
        events:{
          onReady() {
            if (failed) return;
            clearTimeout(timeout);
            ready=true;
            player.getIframe().title='Bad Apple!! — Official YouTube video';
            player.unMute();
            notice('');
            changed();
            startIfVisible();
          },
          onStateChange({data}) {
            if (!ready) return;
            playing=data===YT.PlayerState.PLAYING;
            if (playing) {auto=false;blocked=false;notice('')}
            if (data===YT.PlayerState.ENDED && visible && !document.hidden && !blocked) {
              player.seekTo(0,true);
              player.playVideo();
            }
            changed();
          },
          onAutoplayBlocked() {
            if (!ready) return;
            blocked=true;
            playing=false;
            notice('Click PLAY to start.');
            changed();
          },
          onError:event=>fail(event.data)
        }
      });
    }).catch(()=>fail());
  }

  function seek(time) {
    if (!ready) return;
    auto=false;
    pendingSeek={time,until:performance.now()+1200};
    player.seekTo(time,true);
  }

  return {
    start, seek, frameAt: syncedFrame,
    destroy() {
      clearTimeout(timeout);
      observer.disconnect();
      document.removeEventListener('visibilitychange',startIfVisible);
      failed=true;
      ready=playing=auto=false;
      player?.destroy();
    },
    get ready(){return ready},
    get paused(){return !playing},
    get duration(){return ready && player.getDuration() || grid.duration},
    get time() {
      if (!ready) return 0;
      const current=player.getCurrentTime() || 0;
      if (pendingSeek) {
        if (Math.abs(current-pendingSeek.time)>0.2 && performance.now()<pendingSeek.until)
          return pendingSeek.time;
        pendingSeek=null;
      }
      return clock(current,playing ? player.getPlaybackRate() : 0,performance.now()/1000);
    },
    toggle() {
      if (!ready) return;
      auto=false;
      if (playing) player.pauseVideo();
      else {
        if (player.getCurrentTime() === 0 && player.isMuted()) player.unMute();
        player.playVideo();
      }
    }
  };
}
