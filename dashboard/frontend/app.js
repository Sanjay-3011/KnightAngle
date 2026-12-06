(function () {
  'use strict';

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const VEHICLE_SPECS = {
    nexon: { name: 'Tata Nexon (2024)', dist: '1.50 m', tol: '±0.15°' },
    harrier: { name: 'Tata Harrier (2023)', dist: '1.65 m', tol: '±0.15°' },
    xuv700: { name: 'Mahindra XUV700 (2023)', dist: '1.80 m', tol: '±0.10°' },
    creta: { name: 'Hyundai Creta (2024)', dist: '1.60 m', tol: '±0.12°' },
    hector: { name: 'MG Hector (2023)', dist: '1.75 m', tol: '±0.15°' },
  };

  let state = {
    module_connected: false,
    sensors: { imu1: false, cam: false, imu2: false },
    selected_vehicle: { id: 'nexon', name: 'Tata Nexon (2024)', target_distance_m: 1.5, pitch_tolerance_deg: 0.15 },
    flow_state: 'ready',
    progress: 0,
    concise_strip: 'Ready to scan',
    active_tab: 'oem',
    live_telemetry: {
      imu1_pitch: 0, imu1_roll: 0,
      imu2_pitch: 0, imu2_roll: 0,
      mount_pitch: 0, mount_roll: 0,
      env_pitch: 0, env_roll: 0,
      floor_pitch: 0, floor_roll: 0,
    },
    cards: { imu1: null, imu2: null, mount: null, env: null },
    logs: [],
    last_completed_session: null,
  };

  let frames = { traditional: null, smart: null, oem: null };
  let currentScreen = 'home'; // 'home' | 'bay' | 'report'
  let reportReturnTo = 'home';
  let activeReportSession = null;
  let sessionsCache = [];

  // Smooth tweened display values
  const tweenState = {
    imu1_p: 0, imu1_r: 0,
    imu2_p: 0, imu2_r: 0,
    mount_p: 0, mount_r: 0,
    env_p: 0, env_r: 0,
  };

  // Waveform rolling buffers
  const WAVE_LEN = 56;
  const waveImu1 = new Array(WAVE_LEN).fill(0);
  const waveImu2 = new Array(WAVE_LEN).fill(0);
  const waveB1 = new Array(WAVE_LEN).fill(0);

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  function fmtDeg(val) {
    const n = Number(val) || 0;
    const sign = n > 0.004 ? '+' : '';
    return `${sign}${n.toFixed(2)}°`;
  }

  function showScreen(name) {
    currentScreen = name;
    $('view-home').classList.toggle('hidden', name !== 'home');
    $('view-bay').classList.toggle('hidden', name !== 'bay');
    $('view-report').classList.toggle('hidden', name !== 'report');
    window.scrollTo(0, 0);
  }

  // ==================== WEBSOCKET & API ====================
  // Backend URL resolution (supports same-origin local/AWS AND static Vercel hosting)
  let backendHttpBase = ''; // '' means same-origin
  let isRemoteStaticHost = false;

  function normalizeHttpBase(raw) {
    return String(raw || '').trim().replace(/\/+$/, '');
  }

  function apiUrl(path) {
    return `${backendHttpBase}${path}`;
  }

  function wsUrl(path) {
    if (!backendHttpBase) {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${window.location.host}${path}`;
    }
    const u = new URL(backendHttpBase);
    const proto = u.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${u.host}${path}`;
  }

  async function detectBackendOrigin() {
    const params = new URLSearchParams(window.location.search);
    const qBackend = params.get('backend');
    if (qBackend) {
      const clean = normalizeHttpBase(qBackend);
      try { localStorage.setItem('ka_backend_url', clean); } catch (_) {}
      backendHttpBase = clean;
      isRemoteStaticHost = true;
      $('btn-backend-settings').classList.remove('hidden');
      return;
    }

    try {
      const probe = await fetch('/api/health', { cache: 'no-store' });
      if (probe.ok) {
        const info = await probe.json();
        if (info && info.service === 'knightangle-dashboard-backend') {
          backendHttpBase = '';
          isRemoteStaticHost = false;
          return;
        }
      }
    } catch (_) {}

    // Hosted statically (e.g. Vercel): connect to saved backend or localhost:8000
    isRemoteStaticHost = true;
    $('btn-backend-settings').classList.remove('hidden');
    let saved = '';
    try { saved = localStorage.getItem('ka_backend_url') || ''; } catch (_) {}
    backendHttpBase = normalizeHttpBase(saved) || 'http://localhost:8000';
  }

  let ws = null;
  let reconnectTimer = null;
  let pollTimer = null;

  async function pollStateFallback() {
    if (ws && ws.readyState === WebSocket.OPEN) return;
    try {
      const inc = currentScreen === 'bay' ? '?include_frames=1' : '';
      const resp = await fetch(apiUrl(`/api/state${inc}`), { cache: 'no-store' });
      if (resp.ok) {
        const data = await resp.json();
        applyFullState(data);
        return;
      }
    } catch (_) {}
    state.module_connected = false;
    state.sensors = { imu1: false, cam: false, imu2: false };
    renderConnectionStatus();
  }

  function startFallbackPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(pollStateFallback, 750);
  }

  function connectWS() {
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) {
      try { ws.close(); } catch (_) {}
    }
    try {
      const url = wsUrl('/ws/dashboard');
      ws = new WebSocket(url);
    } catch (err) {
      console.warn('WebSocket blocked, using HTTP polling fallback:', err);
      startFallbackPolling();
      return;
    }

    ws.onopen = () => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'state') {
          applyFullState(msg);
        } else if (msg.type === 'tick') {
          applyTick(msg);
        }
      } catch (e) {
        console.error('WS message parse error', e);
      }
    };

    ws.onclose = () => {
      startFallbackPolling();
      pollStateFallback();
      reconnectTimer = setTimeout(connectWS, 1500);
    };

    ws.onerror = () => {
      startFallbackPolling();
      try { ws.close(); } catch (_) {}
    };
  }

  function sendCommand(payload) {
    const body = Object.assign({ type: 'command' }, payload);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(body));
    } else {
      fetch(apiUrl('/api/command'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      }).catch(() => {});
    }
  }

  function applyFullState(msg) {
    const prevFlow = state.flow_state;
    state = Object.assign({}, state, msg);
    if (msg.frames) {
      for (const k of ['traditional', 'smart', 'oem']) {
        if (msg.frames[k]) frames[k] = msg.frames[k];
      }
    }
    if (!state.module_connected) {
      frames = { traditional: null, smart: null, oem: null };
    }
    renderAll();

    if (msg.flow_state === 'finished' && prevFlow !== 'finished') {
      loadSessions();
    }
  }

  function applyTick(msg) {
    state.module_connected = !!msg.module_connected;
    if (msg.sensors) state.sensors = msg.sensors;
    if (msg.live_telemetry) state.live_telemetry = msg.live_telemetry;
    if (msg.cards) state.cards = msg.cards;
    if (msg.frames) {
      for (const k of ['traditional', 'smart', 'oem']) {
        if (msg.frames[k]) frames[k] = msg.frames[k];
      }
    }

    // Push live waveform samples
    const t = state.live_telemetry;
    waveImu1.shift(); waveImu1.push(Number(t.imu1_pitch) || 0);
    waveImu2.shift(); waveImu2.push(Number(t.imu2_pitch) || 0);
    waveB1.shift(); waveB1.push(Number(t.mount_pitch) || 0);

    renderConnectionStatus();
    if (currentScreen === 'bay') {
      renderActiveFeedImage();
      drawWaveformChart();
    }
  }

  async function loadSessions() {
    try {
      const resp = await fetch(apiUrl('/api/sessions?limit=50'));
      if (!resp.ok) return;
      const data = await resp.json();
      sessionsCache = data.sessions || [];
      renderHistoryList();
    } catch (_) {}
  }

  // ==================== HOME SCREEN RENDERING ====================
  function renderConnectionStatus() {
    const connected = !!state.module_connected;
    const s = state.sensors || { imu1: false, cam: false, imu2: false };

    // Home top ADAS module card
    const homeCard = $('home-module-card');
    const homeIconBox = $('home-module-icon-box');
    const homeChipSvg = $('home-module-chip-svg');
    const homeDot = $('home-module-dot');
    const homeText = $('home-module-text');
    const homeSignal = $('home-module-signal-icon');
    const homeBattery = $('home-module-battery-icon');
    if (connected) {
      homeCard.className = 'rounded-xl bg-surface-container/90 backdrop-blur-md border border-outline-variant px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md';
      homeIconBox.className = 'relative w-11 h-11 rounded-md bg-surface-container-high flex items-center justify-center shrink-0';
      homeChipSvg.setAttribute('class', 'w-6 h-6 text-emerald');
      homeDot.className = 'animate-dot-blink absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-emerald ring-2 ring-surface-container';
      homeText.className = 'font-title text-title-md text-emerald mt-0.5';
      homeText.textContent = 'Connected';
      homeSignal.setAttribute('class', 'w-5 h-4 text-on-surface-variant opacity-80');
      homeBattery.setAttribute('class', 'w-5 h-4 text-on-surface-variant opacity-80');
    } else {
      homeCard.className = 'rounded-xl bg-surface-container/90 backdrop-blur-md border border-outline-variant px-gutter-lg py-gutter-md flex items-center justify-between gap-gutter-md';
      homeIconBox.className = 'relative w-11 h-11 rounded-md bg-surface-container-high flex items-center justify-center shrink-0';
      homeChipSvg.setAttribute('class', 'w-6 h-6 text-on-surface-variant');
      homeDot.className = 'absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-on-surface-variant ring-2 ring-surface-container';
      homeText.className = 'font-title text-title-md text-on-surface-variant mt-0.5';
      homeText.textContent = 'Not connected';
      homeSignal.setAttribute('class', 'w-5 h-4 text-on-surface-variant opacity-35');
      homeBattery.setAttribute('class', 'w-5 h-4 text-on-surface-variant opacity-45');
    }

    // Bay top chip
    const bayChip = $('bay-module-chip');
    const bayDot = $('bay-module-dot');
    const bayText = $('bay-module-text');
    if (connected) {
      bayChip.className = 'min-h-[48px] px-gutter-md rounded-full bg-emerald-container border border-emerald/50 inline-flex items-center gap-gutter-xs text-on-emerald-container shrink-0';
      bayDot.className = 'h-2 w-2 rounded-full bg-emerald shrink-0';
      bayText.textContent = 'ADAS module connected';
    } else {
      bayChip.className = 'min-h-[48px] px-gutter-md rounded-full bg-surface-container-high border border-outline-variant inline-flex items-center gap-gutter-xs text-on-surface-variant shrink-0';
      bayDot.className = 'h-2 w-2 rounded-full bg-on-surface-variant shrink-0';
      bayText.textContent = 'ADAS module not connected';
    }

    // Raspberry Pi 5 Card
    const piDot = $('pi-dot');
    const piTitle = $('pi-title');
    const piRate = $('pi-rate-chip');
    if (connected) {
      piDot.className = 'animate-dot-blink inline-flex h-3 w-3 rounded-full bg-emerald';
      piTitle.textContent = 'Raspberry Pi 5 connected';
      piTitle.className = 'font-title text-title-md text-on-surface';
      piRate.textContent = '100 Hz';
      piRate.className = 'px-gutter-sm py-gutter-xs rounded-full bg-emerald-container text-on-emerald-container font-mono text-mono-sm';
    } else {
      piDot.className = 'inline-flex h-3 w-3 rounded-full bg-on-surface-variant';
      piTitle.textContent = 'Raspberry Pi 5 disconnected';
      piTitle.className = 'font-title text-title-md text-on-surface-variant';
      piRate.textContent = '-- Hz';
      piRate.className = 'px-gutter-sm py-gutter-xs rounded-full bg-surface-container-high text-on-surface-variant font-mono text-mono-sm';
    }

    // Sensor Tiles (IMU 1, Reference camera, IMU 2)
    updateSensorTile('sensor-imu1-card', 'sensor-imu1-state', connected && s.imu1, 'READY', 'text-cyan-bright', 'IMU 1 disengaged');
    updateSensorTile('sensor-cam-card', 'sensor-cam-state', connected && s.cam, 'LINKED', 'text-emerald', 'Camera disengaged');
    updateSensorTile('sensor-imu2-card', 'sensor-imu2-state', connected && s.imu2, 'READY', 'text-violet-bright', 'IMU 2 disengaged');

    // Open Calibration Bay CTA availability
    const allHealthy = connected && s.imu1 && s.cam && s.imu2;
    const btnOpenBay = $('btn-open-bay');
    const ctaHelper = $('cta-helper');
    btnOpenBay.disabled = !allHealthy;
    if (allHealthy) {
      ctaHelper.classList.add('hidden');
      btnOpenBay.className = 'w-full min-h-[56px] px-gutter-xl rounded-md bg-emerald text-on-emerald font-label text-label-lg flex items-center justify-center gap-gutter-sm transition-transform duration-state-change active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald';
    } else {
      ctaHelper.classList.remove('hidden');
      btnOpenBay.className = 'w-full min-h-[56px] px-gutter-xl rounded-md bg-surface-container-high text-on-surface-variant border border-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-sm opacity-60 cursor-not-allowed';
    }
  }

  function updateSensorTile(cardId, stateId, healthy, okLabel, okColorClass, failLabel) {
    const card = $(cardId);
    const label = $(stateId);
    if (healthy) {
      card.className = 'rounded-md bg-surface-container-low border border-outline-variant p-gutter-sm flex flex-col items-start gap-gutter-xs text-left';
      label.className = `font-mono text-mono-sm tabular-nums ${okColorClass}`;
      label.textContent = okLabel;
    } else {
      card.className = 'rounded-md bg-red-950/40 border border-red-500/60 p-gutter-sm flex flex-col items-start gap-gutter-xs text-left';
      label.className = 'font-mono text-mono-sm text-red-400 leading-tight';
      label.textContent = failLabel;
    }
  }

  function renderVehicleSelection() {
    const v = state.selected_vehicle || { id: 'nexon', name: 'Tata Nexon (2024)' };
    const spec = VEHICLE_SPECS[v.id] || VEHICLE_SPECS.nexon;
    $('vehicle-select').value = v.id;
    $('spec-dist').textContent = spec.dist;
    $('spec-tol').textContent = spec.tol;
    $('bay-vehicle-title').textContent = v.name || spec.name;
  }

  function createSessionRow(sess, highlight) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className =
      'w-full min-h-[48px] px-gutter-md py-gutter-sm rounded-md flex items-center justify-between gap-gutter-sm text-left hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald ' +
      (highlight ? 'bg-emerald-container/25 border border-emerald/40' : 'bg-surface-container-low border border-outline-variant');
    btn.innerHTML = `
      <div class="flex flex-col gap-gutter-xs min-w-0">
        <div class="flex items-center gap-gutter-sm">
          <span class="font-mono text-mono-sm text-on-surface">${sess.id}</span>
          <span class="font-body text-body-sm text-on-surface-variant truncate">${sess.vehicle_name}</span>
        </div>
        <span class="font-mono text-mono-sm text-on-surface-variant tabular-nums">${sess.completed_at}</span>
      </div>
      <div class="flex items-center gap-gutter-xs shrink-0">
        <span class="px-gutter-sm py-gutter-xs rounded-full bg-emerald-container text-on-emerald-container font-mono text-mono-sm">${sess.status || 'PASS'}</span>
        <span class="material-symbols-outlined text-title-md text-on-surface-variant" aria-hidden="true">chevron_right</span>
      </div>`;
    btn.addEventListener('click', () => {
      $('modal-all-history').classList.add('hidden');
      openReportForSession(sess, 'home');
    });
    return btn;
  }

  function renderHistoryList() {
    const list = $('history-list');
    list.innerHTML = '';
    const latestId = state.last_completed_session ? state.last_completed_session.id : null;
    sessionsCache.slice(0, 4).forEach((sess) => {
      list.appendChild(createSessionRow(sess, latestId && sess.id === latestId));
    });

    const allList = $('all-history-list');
    allList.innerHTML = '';
    sessionsCache.forEach((sess) => {
      allList.appendChild(createSessionRow(sess, latestId && sess.id === latestId));
    });
  }

  // ==================== CALIBRATION BAY RENDERING ====================
  function setStageBadge(el, numText, mode) {
    const numEl = el.querySelector('span:first-child');
    if (mode === 'done') {
      el.className = 'min-h-[48px] px-gutter-xs rounded-sm bg-emerald-container/40 border border-emerald/40 flex flex-col items-center justify-center gap-gutter-xs text-emerald';
      numEl.textContent = '✓';
    } else if (mode === 'active') {
      el.className = 'min-h-[48px] px-gutter-xs rounded-sm bg-emerald-container/60 border border-emerald/50 flex flex-col items-center justify-center gap-gutter-xs text-on-emerald-container animate-pulse';
      numEl.textContent = numText;
    } else {
      el.className = 'min-h-[48px] px-gutter-xs rounded-sm border border-transparent flex flex-col items-center justify-center gap-gutter-xs text-on-surface-variant';
      numEl.textContent = numText;
    }
  }

  function renderStagesAndControls() {
    const f = state.flow_state;
    const s1 = $('stage-1');
    const s2 = $('stage-2');
    const s3 = $('stage-3');

    if (f === 'ready') {
      setStageBadge(s1, '01', 'active');
      setStageBadge(s2, '02', 'pending');
      setStageBadge(s3, '03', 'pending');
    } else if (f === 'scanning') {
      setStageBadge(s1, '01', 'active');
      setStageBadge(s2, '02', 'pending');
      setStageBadge(s3, '03', 'pending');
    } else if (f === 'auto_correcting') {
      setStageBadge(s1, '01', 'done');
      setStageBadge(s2, '02', 'active');
      setStageBadge(s3, '03', 'pending');
    } else if (f === 'ready_to_calibrate') {
      setStageBadge(s1, '01', 'done');
      setStageBadge(s2, '02', 'done');
      setStageBadge(s3, '03', 'pending');
    } else if (f === 'calibrating') {
      setStageBadge(s1, '01', 'done');
      setStageBadge(s2, '02', 'done');
      setStageBadge(s3, '03', 'active');
    } else {
      setStageBadge(s1, '01', 'done');
      setStageBadge(s2, '02', 'done');
      setStageBadge(s3, '03', 'done');
    }

    // Progress bar
    const pWrap = $('progress-wrap');
    const pBar = $('progress-bar');
    if (f === 'scanning' || f === 'calibrating') {
      pWrap.classList.remove('hidden');
      pBar.style.width = `${Math.max(0, Math.min(100, state.progress || 0))}%`;
    } else {
      pWrap.classList.add('hidden');
    }

    // Modals
    $('modal-complete').classList.toggle('hidden', f !== 'complete_modal');

    // Final results card
    const finalCard = $('final-results-card');
    if (f === 'finished' && state.last_completed_session) {
      const sess = state.last_completed_session;
      finalCard.classList.remove('hidden');
      $('final-status-badge').textContent = sess.status || 'PASS';
      $('final-vehicle').textContent = sess.vehicle_name;
      $('final-env').textContent = `${fmtDeg(sess.env_err_pitch)} / ${fmtDeg(sess.env_err_roll)}`;
      $('final-mount').textContent = `${fmtDeg(sess.mount_err_pitch)} / ${fmtDeg(sess.mount_err_roll)}`;
      $('final-duration-time').textContent = `${sess.duration_sec}s • ${sess.completed_time}`;
    } else {
      finalCard.classList.add('hidden');
    }

    // Concise strip & primary button
    $('concise-strip').textContent = state.concise_strip || 'Ready to scan';
    const btn = $('btn-primary');
    const btnTxt = $('primary-btn-text');
    let label = 'START SCAN';
    let enabled = false;

    if (f === 'ready') {
      label = 'START SCAN';
      enabled = !!state.module_connected;
    } else if (f === 'scanning') {
      label = 'SCANNING';
      enabled = false;
    } else if (f === 'auto_correcting') {
      label = 'AUTO CORRECTING';
      enabled = false;
    } else if (f === 'ready_to_calibrate') {
      label = 'START CALIBRATION';
      enabled = !!state.module_connected;
    } else if (f === 'calibrating') {
      label = `CALIBRATING ${state.progress || 0}%`;
      enabled = false;
    } else if (f === 'complete_modal') {
      label = 'CALIBRATING 100%';
      enabled = false;
    } else if (f === 'finished') {
      label = 'GET REPORT';
      enabled = true;
    }

    btnTxt.textContent = label;
    btn.disabled = !enabled;
    if (enabled) {
      btn.className = 'w-full min-h-[56px] px-gutter-xl rounded-md bg-emerald text-on-emerald font-label text-label-lg flex items-center justify-center gap-gutter-sm animate-start-pulse transition-transform duration-state-change active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald';
    } else {
      btn.className = 'w-full min-h-[56px] px-gutter-xl rounded-md bg-surface-container-high text-on-surface-variant border border-outline-variant font-label text-label-lg flex items-center justify-center gap-gutter-sm cursor-not-allowed opacity-70';
    }
  }

  function renderTabs() {
    const tab = state.active_tab || 'oem';
    const map = [
      { id: 'traditional', el: $('tab-traditional'), activeCls: 'bg-orange-container text-on-orange-container border border-orange/50' },
      { id: 'smart', el: $('tab-smart'), activeCls: 'bg-amber-container text-on-amber-container border border-amber/50' },
      { id: 'oem', el: $('tab-oem'), activeCls: 'bg-emerald-container text-on-emerald-container border border-emerald/50' },
    ];
    map.forEach((item) => {
      const isActive = item.id === tab;
      item.el.setAttribute('aria-selected', isActive ? 'true' : 'false');
      item.el.className = 'sim-tab min-h-[48px] px-gutter-xs rounded-sm font-label text-label-sm flex flex-col items-center justify-center transition-colors duration-state-change ' +
        (isActive ? item.activeCls : 'text-on-surface-variant');
    });

    const viewport = $('sim-viewport');
    const lsTitle = $('landscape-title');

    if (tab === 'traditional') {
      viewport.className = 'relative rounded-md bg-[#090d16] border border-orange/50 overflow-hidden select-none touch-none';
      lsTitle.textContent = 'Traditional bay';
    } else if (tab === 'smart') {
      viewport.className = 'relative rounded-md bg-[#090d16] border border-amber/50 overflow-hidden select-none touch-none';
      lsTitle.textContent = 'Smart target';
    } else {
      viewport.className = 'relative rounded-md bg-[#090d16] border border-emerald/40 overflow-hidden select-none touch-none';
      lsTitle.textContent = 'OEM ADAS feed';
    }

    document.querySelectorAll('.ls-tab').forEach((btn) => {
      const k = btn.getAttribute('data-ls-tab');
      const found = map.find((m) => m.id === k);
      btn.className = 'ls-tab min-h-[48px] rounded-sm font-label text-label-sm ' +
        (k === tab && found ? found.activeCls : 'text-on-surface-variant');
    });

    renderActiveFeedImage();
  }

  function renderActiveFeedImage() {
    const tab = state.active_tab || 'oem';
    const b64 = frames[tab];
    const img = $('sim-feed-img');
    const placeholder = $('sim-feed-placeholder');
    const lsImg = $('landscape-feed-img');

    if (b64) {
      const src = `data:image/jpeg;base64,${b64}`;
      img.src = src;
      img.classList.remove('hidden');
      placeholder.classList.add('hidden');
      if (!$('landscape-modal').classList.contains('hidden')) {
        lsImg.src = src;
      }
    } else {
      img.classList.add('hidden');
      placeholder.classList.remove('hidden');
    }
  }

  function renderLogs() {
    const box = $('timestamped-log');
    box.innerHTML = '';
    const items = state.logs || [];
    if (items.length === 0) {
      const empty = document.createElement('div');
      empty.textContent = '--:--:-- Waiting for ADAS module';
      box.appendChild(empty);
      return;
    }
    items.forEach((line) => {
      const div = document.createElement('div');
      div.textContent = line;
      box.appendChild(div);
    });
  }

  function renderAll() {
    renderConnectionStatus();
    renderVehicleSelection();
    renderStagesAndControls();
    renderTabs();
    renderLogs();
  }

  // ==================== SMOOTH NUMBER TWEENING ====================
  function animateTelemetryCards() {
    const cards = state.cards || {};
    const pairs = [
      ['imu1', 'imu1_p', 'imu1_r', 'imu1-pitch', 'imu1-roll'],
      ['imu2', 'imu2_p', 'imu2_r', 'imu2-pitch', 'imu2-roll'],
      ['mount', 'mount_p', 'mount_r', 'mount-pitch', 'mount-roll'],
      ['env', 'env_p', 'env_r', 'env-pitch', 'env-roll'],
    ];

    const alpha = reducedMotion ? 1.0 : 0.25;
    pairs.forEach(([key, pk, rk, pId, rId]) => {
      const c = cards[key];
      const pEl = $(pId);
      const rEl = $(rId);
      if (!c) {
        pEl.textContent = '--';
        rEl.textContent = 'Roll --';
      } else {
        tweenState[pk] += (c.pitch - tweenState[pk]) * alpha;
        tweenState[rk] += (c.roll - tweenState[rk]) * alpha;
        pEl.textContent = fmtDeg(tweenState[pk]);
        rEl.textContent = `Roll ${fmtDeg(tweenState[rk])}`;
      }
    });

    requestAnimationFrame(animateTelemetryCards);
  }

  // ==================== LIVE WAVEFORMS CANVAS ====================
  function drawWaveformChart() {
    const canvas = $('telemetry-chart');
    if (!canvas || $('chart-sheet-body').classList.contains('hidden')) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Zero baseline
    ctx.strokeStyle = '#2A3040';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const maxAbs = Math.max(
      2.5,
      ...waveImu1.map(Math.abs),
      ...waveImu2.map(Math.abs),
      ...waveB1.map(Math.abs)
    );
    const scaleY = (h * 0.42) / maxAbs;

    function plot(arr, color) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      arr.forEach((v, i) => {
        const x = (i / (arr.length - 1)) * w;
        const y = h / 2 - v * scaleY;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }

    plot(waveImu1, '#06B6D4');
    plot(waveImu2, '#8B5CF6');
    plot(waveB1, '#10B981');
  }

  // ==================== REPORT RENDERING ====================
  function renderQRCode(svgEl, seedStr) {
    svgEl.innerHTML = '';
    const ns = 'http://www.w3.org/2000/svg';
    const bg = document.createElementNS(ns, 'rect');
    bg.setAttribute('x', '0'); bg.setAttribute('y', '0');
    bg.setAttribute('width', '36'); bg.setAttribute('height', '36');
    bg.setAttribute('fill', '#ffffff'); bg.setAttribute('stroke', '#0f172a'); bg.setAttribute('stroke-width', '1');
    svgEl.appendChild(bg);

    function finder(x, y) {
      [[0, 10, '#0f172a'], [2, 6, '#ffffff'], [4, 2, '#0f172a']].forEach(([off, sz, fill]) => {
        const r = document.createElementNS(ns, 'rect');
        r.setAttribute('x', String(x + off)); r.setAttribute('y', String(y + off));
        r.setAttribute('width', String(sz)); r.setAttribute('height', String(sz));
        r.setAttribute('fill', fill);
        svgEl.appendChild(r);
      });
    }
    finder(3, 3); finder(23, 3); finder(3, 23);

    let hash = 2166136261;
    for (let i = 0; i < seedStr.length; i++) {
      hash ^= seedStr.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 6; col++) {
        if ((row < 2 && col < 2) || (row < 2 && col > 3) || (row > 3 && col < 2)) continue;
        hash ^= (row * 31 + col * 17);
        hash = Math.imul(hash, 16777619);
        if ((hash >>> 0) % 2 === 0) {
          const r = document.createElementNS(ns, 'rect');
          r.setAttribute('x', String(14 + col * 3));
          r.setAttribute('y', String(14 + row * 3));
          r.setAttribute('width', '2.5');
          r.setAttribute('height', '2.5');
          r.setAttribute('fill', '#0f172a');
          svgEl.appendChild(r);
        }
      }
    }
  }

  function openReportForSession(sess, returnTo) {
    activeReportSession = sess;
    reportReturnTo = returnTo || 'home';

    $('rpt-header-meta').textContent = `RPT ${sess.id} • ${sess.completed_at}:${(sess.completed_time || '00:00:00').slice(-2)}`;
    $('rpt-stamp').textContent = sess.status || 'PASS';
    $('rpt-vehicle').textContent = `${sess.make} ${sess.model}`;
    $('rpt-year').textContent = String(sess.year);
    $('rpt-camera').textContent = sess.camera_type || 'Front ADAS Camera';
    $('rpt-vin').textContent = sess.vin || '--';
    $('rpt-reg').textContent = sess.reg_no || '--';
    $('rpt-workshop').textContent = sess.workshop_name || 'Apex ADAS Bay';
    $('rpt-bay').textContent = sess.bay || 'Bay 04';
    $('rpt-tech').textContent = sess.technician || 'R. Kulkarni';
    $('rpt-module').textContent = sess.module_id || 'KA-MOD-5504';
    $('rpt-hw').textContent = sess.hardware || 'Raspberry Pi 5';
    $('rpt-sw').textContent = sess.software_version || 'KnightAngle OS v2.4.1';
    $('rpt-proc').textContent = `${Number(sess.target_distance_m || 1.5).toFixed(2)} m • ±${Number(sess.pitch_tolerance_deg || 0.15).toFixed(2)}°`;

    $('rpt-imu1').textContent = `${fmtDeg(sess.imu1_pitch)} / ${fmtDeg(sess.imu1_roll)}`;
    $('rpt-imu2').textContent = `${fmtDeg(sess.imu2_pitch)} / ${fmtDeg(sess.imu2_roll)}`;
    $('rpt-mount').textContent = `${fmtDeg(sess.mount_err_pitch)} / ${fmtDeg(sess.mount_err_roll)}`;
    $('rpt-env').textContent = `${fmtDeg(sess.env_err_pitch)} / ${fmtDeg(sess.env_err_roll)}`;
    $('rpt-correction').textContent =
      `Mount error compensated (${fmtDeg(sess.mount_err_pitch)}); OEM target inverse warped for Environmental error (A) (${fmtDeg(sess.env_err_pitch)}).`;
    $('rpt-res-status').textContent = sess.status || 'PASS';
    $('rpt-dur').textContent = `${sess.duration_sec}s`;
    $('rpt-time').textContent = sess.completed_time || '--';

    const logsEl = $('rpt-logs');
    logsEl.innerHTML = '';
    (sess.logs || []).forEach((line) => {
      const d = document.createElement('div');
      d.textContent = line;
      logsEl.appendChild(d);
    });

    const dateOnly = (sess.completed_at || '').split(' ')[0] || '2026-12-06';
    $('rpt-sign-tech').textContent = `${sess.technician || 'Technician'} • ${dateOnly}`;
    $('rpt-sign-sup').textContent = `${sess.supervisor || 'Supervisor'} • ${dateOnly}`;
    renderQRCode($('rpt-qr'), `${sess.id}|${sess.vin}|${sess.completed_at}`);

    showScreen('report');
  }

  // ==================== INTERACTIONS & GESTURES ====================
  $('vehicle-select').addEventListener('change', (e) => {
    const vid = e.target.value;
    const spec = VEHICLE_SPECS[vid] || VEHICLE_SPECS.nexon;
    $('spec-dist').textContent = spec.dist;
    $('spec-tol').textContent = spec.tol;
    sendCommand({ action: 'select_vehicle', vehicle_id: vid });
  });

  $('btn-open-bay').addEventListener('click', () => {
    if (!$('btn-open-bay').disabled) {
      showScreen('bay');
      renderAll();
    }
  });

  $('btn-bay-back').addEventListener('click', () => {
    showScreen('home');
    loadSessions();
  });

  $('btn-view-all-history').addEventListener('click', () => {
    $('modal-all-history').classList.remove('hidden');
  });
  $('btn-close-all-history').addEventListener('click', () => {
    $('modal-all-history').classList.add('hidden');
  });

  // Bay Feed Tabs
  $('tab-traditional').addEventListener('click', () => { state.active_tab = 'traditional'; renderTabs(); sendCommand({ action: 'select_tab', tab: 'traditional' }); });
  $('tab-smart').addEventListener('click', () => { state.active_tab = 'smart'; renderTabs(); sendCommand({ action: 'select_tab', tab: 'smart' }); });
  $('tab-oem').addEventListener('click', () => { state.active_tab = 'oem'; renderTabs(); sendCommand({ action: 'select_tab', tab: 'oem' }); });

  document.querySelectorAll('.ls-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = btn.getAttribute('data-ls-tab');
      state.active_tab = t;
      renderTabs();
      sendCommand({ action: 'select_tab', tab: t });
    });
  });

  // Horizontal Swipe Between Feed Tabs
  const simViewport = $('sim-viewport');
  let swipeActive = false;
  let swipeStartX = 0;
  let swipeStartY = 0;

  simViewport.addEventListener('pointerdown', (e) => {
    if (e.target.closest('#btn-fullscreen')) return;
    swipeActive = true;
    swipeStartX = e.clientX;
    swipeStartY = e.clientY;
    simViewport.setPointerCapture(e.pointerId);
  });

  simViewport.addEventListener('pointerup', (e) => {
    if (!swipeActive) return;
    swipeActive = false;
    const dx = e.clientX - swipeStartX;
    const dy = e.clientY - swipeStartY;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
      const order = ['traditional', 'smart', 'oem'];
      const idx = order.indexOf(state.active_tab);
      const next = order[dx < 0 ? Math.min(2, idx + 1) : Math.max(0, idx - 1)];
      state.active_tab = next;
      renderTabs();
      sendCommand({ action: 'select_tab', tab: next });
    }
  });

  // Fullscreen Landscape Modal
  $('btn-fullscreen').addEventListener('click', () => {
    $('landscape-modal').classList.remove('hidden');
    renderActiveFeedImage();
  });
  $('btn-close-landscape').addEventListener('click', () => {
    $('landscape-modal').classList.add('hidden');
  });

  // Live Waveforms Accordion
  $('sheet-toggle').addEventListener('click', () => {
    const expanded = $('sheet-toggle').getAttribute('aria-expanded') === 'true';
    $('sheet-toggle').setAttribute('aria-expanded', !expanded ? 'true' : 'false');
    $('chart-sheet-body').classList.toggle('hidden', expanded);
    $('sheet-chevron').style.transform = expanded ? 'rotate(0deg)' : 'rotate(180deg)';
    if (!expanded) drawWaveformChart();
  });

  // Primary Flow Button & Modals
  $('btn-primary').addEventListener('click', () => {
    const f = state.flow_state;
    if (f === 'ready') {
      $('modal-before-scan').classList.remove('hidden');
    } else if (f === 'ready_to_calibrate') {
      sendCommand({ action: 'start_calibration' });
    } else if (f === 'finished' && state.last_completed_session) {
      openReportForSession(state.last_completed_session, 'bay');
    }
  });

  $('btn-cancel-scan').addEventListener('click', () => {
    $('modal-before-scan').classList.add('hidden');
  });

  $('btn-confirm-scan').addEventListener('click', () => {
    $('modal-before-scan').classList.add('hidden');
    sendCommand({ action: 'start_scan' });
  });

  $('btn-view-results').addEventListener('click', () => {
    $('modal-complete').classList.add('hidden');
    sendCommand({ action: 'view_results' });
  });

  // Report Screen Actions
  $('btn-report-back').addEventListener('click', () => {
    showScreen(reportReturnTo);
  });

  $('btn-print').addEventListener('click', () => {
    window.print();
  });

  $('btn-go-home').addEventListener('click', () => {
    sendCommand({ action: 'reset_bay' });
    showScreen('home');
    loadSessions();
  });

  $('btn-edit-report-meta').addEventListener('click', () => {
    if (!activeReportSession) return;
    $('edit-vin').value = activeReportSession.vin || '';
    $('edit-reg').value = activeReportSession.reg_no || '';
    $('edit-bay').value = activeReportSession.bay || '';
    $('edit-tech').value = activeReportSession.technician || '';
    $('modal-edit-report').classList.remove('hidden');
  });

  $('btn-cancel-edit-report').addEventListener('click', () => {
    $('modal-edit-report').classList.add('hidden');
  });

  $('form-edit-report').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeReportSession) return;
    const sid = encodeURIComponent(activeReportSession.id);
    try {
      const resp = await fetch(apiUrl(`/api/sessions/${sid}`), {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          vin: $('edit-vin').value,
          reg_no: $('edit-reg').value,
          bay: $('edit-bay').value,
          technician: $('edit-tech').value,
        }),
      });
      if (resp.ok) {
        const data = await resp.json();
        activeReportSession = data.session;
        openReportForSession(activeReportSession, reportReturnTo);
        loadSessions();
      }
    } catch (_) {}
    $('modal-edit-report').classList.add('hidden');
  });

  // Backend Server URL modal (for Vercel / Remote Static Hosting)
  $('btn-backend-settings').addEventListener('click', () => {
    $('input-backend-url').value = backendHttpBase || 'http://localhost:8000';
    $('modal-backend-url').classList.remove('hidden');
  });

  $('btn-cancel-backend-url').addEventListener('click', () => {
    $('modal-backend-url').classList.add('hidden');
  });

  $('form-backend-url').addEventListener('submit', (e) => {
    e.preventDefault();
    const val = normalizeHttpBase($('input-backend-url').value);
    if (val) {
      backendHttpBase = val;
      try { localStorage.setItem('ka_backend_url', val); } catch (_) {}
      $('modal-backend-url').classList.add('hidden');
      loadSessions();
      connectWS();
    }
  });

  // Init
  detectBackendOrigin().then(() => {
    loadSessions();
    pollStateFallback();
    connectWS();
  });
  requestAnimationFrame(animateTelemetryCards);
})();
