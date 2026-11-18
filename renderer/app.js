'use strict';

(() => {
  const api = window.pomodoro;
  const tile = document.getElementById('tile');
  const timeEl = document.getElementById('time');
  const labelEl = document.getElementById('label');
  const ringEl = document.getElementById('ring');
  const dotsEl = document.getElementById('dots');
  const closeBtn = document.getElementById('close');

  const SESSIONS_PER_CYCLE = 4;
  const LABELS = { focus: 'Focus', break: 'Break', long: 'Long break' };
  const CIRCUMFERENCE = 2 * Math.PI * 74;

  let cfg = { focus: 25, break: 5, long: 15, autoStart: true };
  let mode = 'focus';
  let remaining = cfg.focus * 60000; // ms
  let running = false;
  let endAt = 0;
  let ticker = null;
  let focusDone = 0; // focus sessions finished in the current cycle

  const totalMs = (m = mode) => cfg[m] * 60000;
  const pad = (n) => String(n).padStart(2, '0');

  ringEl.style.strokeDasharray = String(CIRCUMFERENCE);

  for (let i = 0; i < SESSIONS_PER_CYCLE; i += 1) dotsEl.appendChild(document.createElement('i'));

  // ---------- rendering ----------

  function render() {
    const secs = Math.ceil(Math.max(0, remaining) / 1000);
    const text = `${pad(Math.floor(secs / 60))}:${pad(secs % 60)}`;
    timeEl.textContent = text;
    labelEl.textContent = LABELS[mode];
    document.title = `${text} · ${LABELS[mode]}`;
    tile.dataset.mode = mode;
    tile.classList.toggle('running', running);

    const fraction = Math.min(1, Math.max(0, remaining / totalMs()));
    ringEl.style.strokeDashoffset = String(CIRCUMFERENCE * (1 - fraction));

    const filled = mode === 'long' ? SESSIONS_PER_CYCLE : focusDone % SESSIONS_PER_CYCLE;
    [...dotsEl.children].forEach((dot, i) => {
      dot.className = i < filled ? 'done' : (mode === 'focus' && i === filled ? 'current' : '');
    });
  }

  function snapRing() {
    ringEl.classList.add('no-anim');
    render();
    void ringEl.getBoundingClientRect();
    ringEl.classList.remove('no-anim');
  }

  // ---------- timer ----------

  function tick() {
    remaining = endAt - Date.now();
    if (remaining <= 0) {
      advance(true);
    } else {
      render();
    }
  }

  function start() {
    if (running) return;
    if (remaining <= 0) remaining = totalMs();
    running = true;
    endAt = Date.now() + remaining;
    ticker = setInterval(tick, 200);
    render();
  }

  function pause() {
    if (!running) return;
    remaining = Math.max(0, endAt - Date.now());
    running = false;
    clearInterval(ticker);
    ticker = null;
    render();
  }

  function toggle() {
    if (running) pause(); else start();
  }

  function reset() {
    running = false;
    clearInterval(ticker);
    ticker = null;
    remaining = totalMs();
    snapRing();
  }

  // Move to the next mode. `natural` = the countdown hit zero (chime + toast).
  function advance(natural) {
    const previous = mode;
    let next;
    if (previous === 'focus') {
      focusDone += 1;
      next = focusDone % SESSIONS_PER_CYCLE === 0 ? 'long' : 'break';
    } else {
      next = 'focus';
      if (previous === 'long') focusDone = 0;
    }

    running = false;
    clearInterval(ticker);
    ticker = null;
    mode = next;
    remaining = totalMs();

    if (natural) {
      chime();
      if (previous === 'focus') {
        api.notify(
          'Focus session complete',
          next === 'long' ? `Time for a ${cfg.long}-minute long break.` : `Take a ${cfg.break}-minute break.`,
        );
      } else {
        api.notify('Break is over', 'Time to focus.');
      }
    }

    snapRing();
    if (natural && cfg.autoStart) start();
  }

  function applySettings(next) {
    const untouched = !running && remaining === totalMs();
    const oldTotal = totalMs();
    const elapsed = running ? oldTotal - (endAt - Date.now()) : oldTotal - remaining;
    cfg = { ...cfg, ...next };
    const newTotal = totalMs();

    if (untouched) {
      remaining = newTotal;
    } else {
      remaining = Math.max(0, newTotal - elapsed); // keep progress already made
      if (running) endAt = Date.now() + remaining;
    }
    snapRing();
  }

  // ---------- chime (soft, synthesised: no audio assets) ----------

  let audioCtx = null;
  function chime() {
    try {
      audioCtx = audioCtx || new AudioContext();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const now = audioCtx.currentTime;
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        const t = now + i * 0.22;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
        osc.connect(gain).connect(audioCtx.destination);
        osc.start(t);
        osc.stop(t + 1.5);
      });
    } catch (err) {
      console.error('Chime failed:', err);
    }
  }

  // ---------- mouse: drag anywhere, click = start/pause, double-click = reset ----------

  const DRAG_THRESHOLD = 4;
  const DOUBLE_CLICK_MS = 350;
  let press = null; // { x, y, moved }
  let lastClick = 0;

  tile.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || e.target.closest('#close')) return;
    press = { x: e.screenX, y: e.screenY, moved: false };
    api.dragStart();
  });

  window.addEventListener('mousemove', (e) => {
    if (!press || press.moved) return;
    if (Math.hypot(e.screenX - press.x, e.screenY - press.y) > DRAG_THRESHOLD) press.moved = true;
  });

  function endPress(isClickAllowed) {
    if (!press) return;
    const wasDrag = press.moved;
    press = null;
    api.dragEnd();
    if (wasDrag || !isClickAllowed) {
      lastClick = 0;
      return;
    }
    const now = Date.now();
    if (now - lastClick < DOUBLE_CLICK_MS) {
      lastClick = 0;
      reset();
    } else {
      lastClick = now;
      toggle();
    }
  }

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) endPress(true);
  });
  window.addEventListener('blur', () => endPress(false));

  tile.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    endPress(false);
    api.showMenu({ running });
  });

  closeBtn.addEventListener('click', () => api.quit());

  // ---------- main-process messages ----------

  api.onCommand((command) => {
    if (command === 'toggle') toggle();
    else if (command === 'reset') reset();
    else if (command === 'skip') advance(false);
  });
  api.onSettings(applySettings);

  render();
  api.getSettings().then(applySettings);
})();
