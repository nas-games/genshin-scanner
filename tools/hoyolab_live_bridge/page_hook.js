(() => {
  if (window.__TEYVAT_LIVE_BRIDGE_LOADED__) return;
  window.__TEYVAT_LIVE_BRIDGE_LOADED__ = true;

  const MAP_SLUGS_BY_ID = {
    2: 'teyvat',
    7: 'enkanomiya',
    9: 'chasm-underground',
    34: 'sea-of-bygone-eras',
    36: 'ancient-sacred-mountain',
    37: 'temple-of-space',
    40: 'frost-moon',
  };

  let reqSeq = 1;
  const pending = new Map();

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== 'teyvat-live-ext' || !msg.id) return;
    const cb = pending.get(msg.id);
    if (!cb) return;
    pending.delete(msg.id);
    cb(msg);
  });

  function sendExt(type, payload = null) {
    return new Promise((resolve) => {
      const id = reqSeq++;
      const timer = setTimeout(() => {
        if (pending.has(id)) {
          pending.delete(id);
          resolve({ ok: false, error: 'timeout' });
        }
      }, 4000);
      pending.set(id, (resp) => {
        clearTimeout(timer);
        resolve(resp);
      });
      window.postMessage(
        { source: 'teyvat-live-page', id, type, payload },
        window.location.origin,
      );
    });
  }

  function isLeafletMap(obj) {
    return Boolean(
      obj
      && typeof obj === 'object'
      && typeof obj.panTo === 'function'
      && typeof obj.setView === 'function'
      && typeof obj.latLngToContainerPoint === 'function'
      && typeof obj.containerPointToLatLng === 'function'
      && typeof obj.getCenter === 'function',
    );
  }

  function extractLeafletFromVm(vm) {
    if (!vm || typeof vm !== 'object') return null;
    if (isLeafletMap(vm.map)) return vm.map;
    if (isLeafletMap(vm.mapInstance)) return vm.mapInstance;
    for (const key of Object.keys(vm)) {
      if (key.startsWith('$') || key.startsWith('_')) continue;
      let val;
      try {
        val = vm[key];
      } catch {
        continue;
      }
      if (isLeafletMap(val)) return val;
    }
    return null;
  }

  let warnedNoHook = false;

  function findLeafletAndVm() {
    const container = document.querySelector('.leaflet-container');
    if (container) {
      let node = container;
      for (let i = 0; i < 12 && node; i += 1) {
        const vm = node.__vue__;
        if (vm) {
          const m = extractLeafletFromVm(vm);
          if (m) return { map: m, vm, container };
          if (vm.$parent) {
            const pm = extractLeafletFromVm(vm.$parent);
            if (pm) return { map: pm, vm: vm.$parent, container };
          }
        }
        node = node.parentElement;
      }
    }

    const appRoot = document.querySelector('#app')?.__vue__ || document.querySelector('.app')?.__vue__;
    if (appRoot) {
      const queue = [{ vm: appRoot, depth: 0 }];
      const seen = new Set();
      while (queue.length > 0) {
        const { vm, depth } = queue.shift();
        if (!vm || seen.has(vm) || depth > 8) continue;
        seen.add(vm);
        const m = extractLeafletFromVm(vm);
        if (m) {
          const cont = container || vm.$el?.querySelector?.('.leaflet-container') || vm.$refs?.map;
          return { map: m, vm, container: cont || null };
        }
        if (Array.isArray(vm.$children)) {
          for (const ch of vm.$children) queue.push({ vm: ch, depth: depth + 1 });
        }
      }
    }

    if (container && !warnedNoHook) {
      warnedNoHook = true;
      console.warn('[Live Map Sync] Found .leaflet-container but could not locate Leaflet map instance on Vue tree.');
    }
    return null;
  }

  function detectMapId(vm) {
    const paramId = vm?.$route?.params?.mapId;
    if (paramId && /^\d+$/.test(String(paramId))) return Number(paramId);
    const hashMatch = window.location.hash.match(/\/map\/(\d+)/);
    if (hashMatch) return Number(hashMatch[1]);
    const pathMatch = window.location.pathname.match(/\/map\/(\d+)/);
    if (pathMatch) return Number(pathMatch[1]);
    const queryMatch = window.location.search.match(/[?&]map_id=(\d+)/);
    if (queryMatch) return Number(queryMatch[1]);
    return null;
  }

  function injectStyles() {
    if (document.getElementById('teyvat-live-style')) return;
    const style = document.createElement('style');
    style.id = 'teyvat-live-style';
    style.textContent = `
      #teyvat-live-hud {
        position: fixed;
        top: 12px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 99999;
        display: flex;
        align-items: center;
        gap: 7px;
        padding: 6px 10px;
        border-radius: 999px;
        background: rgba(11, 16, 29, 0.90);
        border: 1px solid rgba(230, 190, 106, 0.45);
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.5);
        backdrop-filter: blur(10px);
        color: #f1f5f9;
        font-family: "Segoe UI", system-ui, sans-serif;
        font-size: 12px;
        line-height: 1;
        user-select: none;
      }
      #teyvat-live-hud .tl-status {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding-right: 4px;
        font-weight: 600;
        white-space: nowrap;
      }
      #teyvat-live-hud .tl-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: #64748b;
      }
      #teyvat-live-hud .tl-status.is-live .tl-dot {
        background: #2dd4bf;
        box-shadow: 0 0 8px rgba(45, 212, 191, 0.9);
      }
      #teyvat-live-hud .tl-status.is-live { color: #2dd4bf; }
      #teyvat-live-hud .tl-status.is-mmap .tl-dot {
        background: #f7db94;
        box-shadow: 0 0 8px rgba(247, 219, 148, 0.9);
      }
      #teyvat-live-hud .tl-status.is-mmap { color: #f7db94; }
      #teyvat-live-hud .tl-status.is-paused .tl-dot { background: #fbbf24; }
      #teyvat-live-hud .tl-status.is-paused { color: #fbbf24; }
      #teyvat-live-hud .tl-screen {
        display: inline-flex;
        align-items: center;
        padding: 4px 8px;
        border-radius: 999px;
        border: 1px solid rgba(148, 163, 184, 0.3);
        background: rgba(15, 23, 42, 0.78);
        color: #94a3b8;
        font-size: 11px;
        font-weight: 600;
        white-space: nowrap;
      }
      #teyvat-live-hud .tl-screen.is-world {
        border-color: rgba(45, 212, 191, 0.42);
        background: rgba(45, 212, 191, 0.12);
        color: #99f6e4;
      }
      #teyvat-live-hud .tl-screen.is-map {
        border-color: rgba(247, 219, 148, 0.45);
        background: rgba(247, 219, 148, 0.12);
        color: #f7db94;
      }
      #teyvat-live-hud .tl-screen.is-menu {
        border-color: rgba(96, 165, 250, 0.48);
        background: rgba(59, 130, 246, 0.16);
        color: #bfdbfe;
      }
      #teyvat-live-hud .tl-acct {
        font-size: 10.5px;
        font-weight: 700;
        padding: 2px 7px;
        border-radius: 999px;
        color: #f7db94;
        border: 1px solid rgba(230, 190, 106, 0.45);
        background: rgba(230, 190, 106, 0.14);
        white-space: nowrap;
      }
      #teyvat-live-hud .tl-acct.is-unbound {
        border-style: dashed;
        color: #fde68a;
        border-color: rgba(251, 191, 36, 0.5);
        background: rgba(251, 191, 36, 0.1);
      }
      #teyvat-live-hud button {
        border: 1px solid rgba(148, 163, 184, 0.3);
        background: rgba(23, 34, 58, 0.9);
        color: #e2e8f0;
        border-radius: 999px;
        padding: 4px 9px;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        white-space: nowrap;
      }
      #teyvat-live-hud button:hover {
        border-color: rgba(230, 190, 106, 0.7);
      }
      #teyvat-live-hud button.is-on {
        border-color: #2dd4bf;
        background: rgba(45, 212, 191, 0.16);
        color: #2dd4bf;
      }
      #teyvat-live-overlay {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 650;
        overflow: hidden;
      }
      #teyvat-live-svg {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        pointer-events: none;
      }
      #teyvat-live-player {
        position: absolute !important;
        width: 28px !important;
        height: 28px !important;
        margin-left: -14px !important;
        margin-top: -14px !important;
        padding: 0 !important;
        pointer-events: none;
        display: none;
        transform-origin: 50% 50% !important;
        transition: transform 0.15s linear;
        filter: drop-shadow(0 2px 5px rgba(0, 0, 0, 0.85)) drop-shadow(0 0 6px rgba(40, 224, 255, 0.55));
      }
      #teyvat-live-player svg {
        display: block !important;
        position: static !important;
        width: 28px !important;
        height: 28px !important;
        margin: 0 !important;
        transform: none !important;
      }
      #teyvat-live-crosshair {
        position: absolute;
        width: 42px;
        height: 42px;
        margin-left: -21px;
        margin-top: -21px;
        pointer-events: none;
        display: none;
      }
      #teyvat-live-crosshair .tl-xhair-ring {
        position: absolute;
        inset: 5px;
        border-radius: 50%;
        border: 2px solid #f7db94;
        box-shadow: 0 0 12px rgba(247, 219, 148, 0.65);
      }
      #teyvat-live-crosshair .tl-xhair-h,
      #teyvat-live-crosshair .tl-xhair-v {
        position: absolute;
        background: #f7db94;
        box-shadow: 0 0 6px rgba(0, 0, 0, 0.85);
      }
      #teyvat-live-crosshair .tl-xhair-h {
        left: 0;
        right: 0;
        top: 20px;
        height: 2px;
      }
      #teyvat-live-crosshair .tl-xhair-v {
        top: 0;
        bottom: 0;
        left: 20px;
        width: 2px;
      }
      #teyvat-live-toast {
        position: fixed;
        bottom: 24px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 100000;
        padding: 7px 14px;
        border-radius: 999px;
        background: rgba(11, 16, 29, 0.94);
        border: 1px solid #e6be6a;
        color: #f7db94;
        font-family: "Segoe UI", system-ui, sans-serif;
        font-size: 12px;
        font-weight: 600;
        display: none;
      }
    `;
    document.head.appendChild(style);
  }

  const PREFS_KEY = 'teyvatLiveSync.prefs';

  function loadPrefs() {
    try {
      const raw = window.localStorage.getItem(PREFS_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : null;
    } catch {
      return null;
    }
  }

  function savePrefs() {
    try {
      window.localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({ follow: state.followOn, trail: state.showTrail }),
      );
    } catch {
      // Ignore storage quota/access errors
    }
  }

  const savedPrefs = loadPrefs();

  const state = {
    map: null,
    vm: null,
    container: null,
    overlayEl: null,
    svgEl: null,
    trailPoly: null,
    playerEl: null,
    arrowEl: null,
    crosshairEl: null,
    hudStatusEl: null,
    hudStatusText: null,
    hudScreenEl: null,
    hudAcctEl: null,
    btnFollow: null,
    btnTrail: null,
    followOn: typeof savedPrefs?.follow === 'boolean' ? savedPrefs.follow : false,
    followInitialized: typeof savedPrefs?.follow === 'boolean',
    showTrail: typeof savedPrefs?.trail === 'boolean' ? savedPrefs.trail : true,
    lastPan: null,
    livePos: null,
    trail: [],
    lastTrailFloorId: null,
    activeMapId: null,
    toastTimer: null,
    polling: false,
    offlineLogged: false,
  };

  function showToast(msg) {
    let el = document.getElementById('teyvat-live-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'teyvat-live-toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      el.style.display = 'none';
    }, 2200);
  }

  function updateFollowBtn() {
    if (!state.btnFollow) return;
    state.btnFollow.textContent = `Follow: ${state.followOn ? 'ON' : 'OFF'}`;
    state.btnFollow.classList.toggle('is-on', state.followOn);
  }

  function updateTrailBtn() {
    if (!state.btnTrail) return;
    state.btnTrail.textContent = `Trail: ${state.showTrail ? 'ON' : 'OFF'}`;
    state.btnTrail.classList.toggle('is-on', state.showTrail);
  }

  function buildHud() {
    if (document.getElementById('teyvat-live-hud')) return;
    const hud = document.createElement('div');
    hud.id = 'teyvat-live-hud';
    hud.innerHTML = `
      <span class="tl-status"><span class="tl-dot"></span><span class="tl-text">Connecting…</span></span>
      <span class="tl-screen" title="Recognized game screen">—</span>
      <span class="tl-acct" hidden title="Detected in-game account"></span>
      <button type="button" data-act="follow">Follow: OFF</button>
      <button type="button" data-act="trail" class="is-on">Trail: ON</button>
      <button type="button" data-act="clear-trail" title="Clear recorded red trail">Clear</button>
      <button type="button" data-act="relock" title="Force global minimap relock">Relock</button>
    `;
    document.body.appendChild(hud);
    state.hudStatusEl = hud.querySelector('.tl-status');
    state.hudStatusText = hud.querySelector('.tl-text');
    state.hudScreenEl = hud.querySelector('.tl-screen');
    state.hudAcctEl = hud.querySelector('.tl-acct');
    state.btnFollow = hud.querySelector('[data-act="follow"]');
    state.btnTrail = hud.querySelector('[data-act="trail"]');
    updateFollowBtn();
    updateTrailBtn();

    state.btnFollow.addEventListener('click', () => {
      state.followOn = !state.followOn;
      state.followInitialized = true;
      updateFollowBtn();
      savePrefs();
      if (state.followOn && state.livePos?.locked && state.map) {
        state.lastPan = [state.livePos.y, state.livePos.x];
        state.map.panTo([state.livePos.y, state.livePos.x], { animate: true, duration: 0.25 });
      }
    });
    state.btnTrail.addEventListener('click', () => {
      state.showTrail = !state.showTrail;
      updateTrailBtn();
      savePrefs();
      renderOverlay();
    });
    hud.querySelector('[data-act="clear-trail"]').addEventListener('click', () => {
      state.trail = [];
      state.lastTrailFloorId = null;
      renderOverlay();
      showToast('Trail cleared');
    });
    hud.querySelector('[data-act="relock"]').addEventListener('click', async () => {
      await sendExt('SET_CONFIG', { relock: true });
      showToast('Forcing minimap relock…');
    });
  }

  function ensureOverlayDom(container) {
    let el = container.querySelector('#teyvat-live-overlay');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'teyvat-live-overlay';
    el.innerHTML = `
      <svg id="teyvat-live-svg" xmlns="http://www.w3.org/2000/svg">
        <path id="teyvat-live-trail" fill="none" stroke="#ef4444" stroke-width="3" stroke-opacity="0.88" stroke-dasharray="6 6" stroke-linecap="round" stroke-linejoin="round" d=""></path>
      </svg>
      <div id="teyvat-live-player">
        <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
          <path d="M14 2.5 23.5 24 14 19.2 4.5 24Z" fill="#26e6ff" stroke="#07101c" stroke-width="2.2" stroke-linejoin="round"/>
          <path d="M14 6.5 19.4 19.6 14 17 8.6 19.6Z" fill="#9ef7ff" opacity="0.72"/>
        </svg>
      </div>
      <div id="teyvat-live-crosshair">
        <div class="tl-xhair-ring"></div>
        <div class="tl-xhair-h"></div>
        <div class="tl-xhair-v"></div>
      </div>
    `;
    container.appendChild(el);
    state.overlayEl = el;
    state.svgEl = el.querySelector('#teyvat-live-svg');
    state.trailPoly = el.querySelector('#teyvat-live-trail');
    state.playerEl = el.querySelector('#teyvat-live-player');
    state.crosshairEl = el.querySelector('#teyvat-live-crosshair');
    return el;
  }

  function renderOverlay() {
    if (!state.map || !state.playerEl || !state.trailPoly) return;
    const data = state.livePos;
    const curMapId = state.activeMapId || data?.map_id;
    const sameMap = data?.locked && (!curMapId || Number(data.map_id) === Number(curMapId));

    if (sameMap) {
      const pt = state.map.latLngToContainerPoint([data.y, data.x]);
      if (data.mode === 'm_map') {
        state.playerEl.style.display = 'none';
        if (state.crosshairEl) {
          state.crosshairEl.style.display = 'block';
          state.crosshairEl.style.left = `${pt.x}px`;
          state.crosshairEl.style.top = `${pt.y}px`;
        }
      } else {
        if (state.crosshairEl) state.crosshairEl.style.display = 'none';
        state.playerEl.style.display = 'block';
        state.playerEl.style.left = `${pt.x}px`;
        state.playerEl.style.top = `${pt.y}px`;
        const hdg = typeof data.heading === 'number' ? data.heading : 0;
        state.playerEl.style.transform = `rotate(${hdg}deg)`;
      }
    } else {
      state.playerEl.style.display = 'none';
      if (state.crosshairEl) state.crosshairEl.style.display = 'none';
    }

    const showMapMatch = !data || !curMapId || Number(data.map_id) === Number(curMapId);
    if (state.showTrail && state.trail.length >= 2 && showMapMatch) {
      const cmds = [];
      let segLen = 0;
      for (let i = 0; i < state.trail.length; i += 1) {
        const [y, x, isBreak] = state.trail[i];
        const p = state.map.latLngToContainerPoint([y, x]);
        const px = p.x.toFixed(1);
        const py = p.y.toFixed(1);
        if (i === 0 || isBreak) {
          cmds.push(`M${px},${py}`);
          segLen = 1;
        } else {
          cmds.push(`L${px},${py}`);
          segLen += 1;
        }
      }
      state.trailPoly.setAttribute('d', segLen >= 1 && cmds.length >= 2 ? cmds.join(' ') : '');
    } else {
      state.trailPoly.setAttribute('d', '');
    }
  }

  function attachMap(found) {
    if (!found.container) return;
    if (state.map === found.map && state.container === found.container) return;
    state.map = found.map;
    state.vm = found.vm;
    state.container = found.container;
    state.lastPan = null;

    ensureOverlayDom(state.container);
    state.map.on('move zoom viewreset moveend zoomend resize', renderOverlay);
    state.map.on('dragstart', () => {
      if (state.followOn) {
        state.followOn = false;
        state.followInitialized = true;
        updateFollowBtn();
        savePrefs();
      }
    });
    state.map.on('click', (ev) => {
      if (!ev?.originalEvent?.shiftKey || !ev?.latlng) return;
      const x = Math.round(ev.latlng.lng * 10) / 10;
      const y = Math.round(ev.latlng.lat * 10) / 10;
      const mid = state.activeMapId || detectMapId(state.vm) || 2;
      const slug = MAP_SLUGS_BY_ID[mid] || String(mid);
      const text = `map=${slug} x=${x} y=${y}`;
      navigator.clipboard?.writeText(text).catch(() => {});
      showToast(`Copied: ${text}`);
    });
    renderOverlay();
  }

  async function pollOnce() {
    if (state.polling) return;
    state.polling = true;
    try {
      const needAttach = !state.map || !state.container || !document.contains(state.container);
      if (needAttach) {
        const found = findLeafletAndVm();
        if (found) {
          attachMap(found);
        }
      }
      if (state.vm) {
        const detId = detectMapId(state.vm);
        if (detId && detId !== state.activeMapId) {
          state.activeMapId = detId;
          state.trail = [];
          state.lastPan = null;
          const cfgResp = await sendExt('SET_CONFIG', { map_id: detId });
          if (cfgResp && !cfgResp.ok && cfgResp.error !== 'timeout') {
            showToast(`Map #${detId} isn't supported by the tracker`);
          }
        }
      }

      const resp = await sendExt('GET_POS');
      if (!resp?.ok || !resp.data?.available) {
        if (!state.offlineLogged) {
          state.offlineLogged = true;
          console.debug('[Live Map Sync] Local server unreachable:', resp?.error || 'no response');
        }
        state.livePos = null;
        state.hudStatusEl.className = 'tl-status';
        state.hudStatusText.textContent = 'Tracker Offline';
        state.hudStatusEl.title = resp?.error || 'Tracker offline';
        if (state.hudScreenEl) {
          state.hudScreenEl.className = 'tl-screen';
          state.hudScreenEl.textContent = 'Offline';
        }
        if (state.hudAcctEl) state.hudAcctEl.hidden = true;
        renderOverlay();
        return;
      }
      if (state.offlineLogged) {
        state.offlineLogged = false;
        console.info('[Live Map Sync] Connected to local server.');
      }

      const data = resp.data;
      state.livePos = data;

      if (!state.followInitialized) {
        state.followInitialized = true;
        state.followOn = true;
        updateFollowBtn();
      }

      const scoreTxt = typeof data.score === 'number' ? data.score.toFixed(2) : '—';
      const fpsTxt = typeof data.fps === 'number' ? `${data.fps.toFixed(1)} fps` : '—';
      const detailTxt = data.reason ? `${data.status}/${data.reason}` : (data.status || 'unknown');
      const screenId = data.screen || (data.locked ? (data.mode === 'm_map' ? 'm_map' : 'open_world') : 'unlabeled');
      const screenLabel = data.screen_label
        || (data.locked ? (data.mode === 'm_map' ? 'World Map' : 'Open World') : 'Unlabeled');
      state.hudStatusEl.title = `${scoreTxt} · ${fpsTxt} · ${detailTxt} · ${screenLabel}`;
      if (state.hudScreenEl) {
        let cls = 'tl-screen';
        if (screenId === 'open_world' || screenId === 'open_world_layered') {
          cls += ' is-world';
        } else if (screenId === 'm_map') {
          cls += ' is-map';
        } else if (screenId !== 'loading' && screenId !== 'game_hidden' && screenId !== 'paused_ui' && screenId !== 'unlabeled' && screenId !== 'initializing') {
          cls += ' is-menu';
        }
        state.hudScreenEl.className = cls;
        state.hudScreenEl.textContent = screenLabel;
        state.hudScreenEl.title = `Screen: ${screenLabel} (${screenId})`;
      }

      if (state.hudAcctEl) {
        const det = data.detected_account;
        if (det && det.detected && det.label) {
          state.hudAcctEl.hidden = false;
          state.hudAcctEl.className = 'tl-acct';
          state.hudAcctEl.textContent = det.label;
          state.hudAcctEl.title = `Active account: ${det.label} (${det.slug}) via ${det.method || 'live'}`;
        } else if (det && det.uid_present && !det.bound) {
          state.hudAcctEl.hidden = false;
          state.hudAcctEl.className = 'tl-acct is-unbound';
          state.hudAcctEl.textContent = 'Unbound';
          state.hudAcctEl.title = 'Unbound in-game login — bind via Paimon Live Guide or web app';
        } else {
          state.hudAcctEl.hidden = true;
        }
      }
      if (data.map_loading) {
        state.hudStatusEl.className = 'tl-status is-paused';
        state.hudStatusText.textContent = 'Loading map…';
      } else if (data.locked) {
        const isMMap = data.mode === 'm_map';
        state.hudStatusEl.className = isMMap ? 'tl-status is-mmap' : 'tl-status is-live';
        const anc = data.anchor ? ` · ${data.anchor}` : '';
        state.hudStatusText.textContent = isMMap ? `Map (M)${anc}` : `Live${anc}`;

        const prev = state.trail[state.trail.length - 1];
        const jump = prev ? Math.hypot(data.x - prev[1], data.y - prev[0]) : 0;
        const curFloorId = data.floor_id ?? null;
        const floorChanged = prev && curFloorId !== state.lastTrailFloorId;
        if (!isMMap) {
          if (jump > 140 || floorChanged) {
            state.trail.push([data.y, data.x, true]);
            if (state.trail.length > 750) state.trail.shift();
          } else if (!prev || jump >= 6) {
            state.trail.push([data.y, data.x, false]);
            if (state.trail.length > 750) state.trail.shift();
          }
          state.lastTrailFloorId = curFloorId;
        }

        if (state.followOn && state.map && (!state.activeMapId || Number(data.map_id) === Number(state.activeMapId))) {
          const panDist = state.lastPan
            ? Math.hypot(data.x - state.lastPan[1], data.y - state.lastPan[0])
            : Infinity;
          if (panDist >= 1.5) {
            state.lastPan = [data.y, data.x];
            const dur = (isMMap || jump > 500) ? 0.25 : 0.22;
            state.map.panTo([data.y, data.x], { animate: true, duration: dur });
          }
        }
      } else {
        state.hudStatusEl.className = 'tl-status is-paused';
        state.hudStatusText.textContent = data.status === 'paused_ui'
          ? (data.reason === 'loading_screen'
            ? 'Loading…'
            : data.reason === 'm_map_unconfirmed'
              ? 'Map (M)…'
              : 'Paused')
          : data.status === 'game_hidden'
            ? 'Game Hidden'
            : 'Searching…';
      }

      renderOverlay();
    } finally {
      state.polling = false;
    }
  }

  injectStyles();
  buildHud();
  setInterval(pollOnce, 220);
})();
