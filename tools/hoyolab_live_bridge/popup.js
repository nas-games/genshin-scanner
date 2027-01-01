(() => {
  const statusCard = document.getElementById('status-card');
  const statusText = document.getElementById('status-text');
  const acctPill = document.getElementById('acct-pill');
  const valRegion = document.getElementById('val-region');
  const valCoords = document.getElementById('val-coords');
  const valMode = document.getElementById('val-mode');
  const valScore = document.getElementById('val-score');
  const btnRelock = document.getElementById('btn-relock');
  const btnCopy = document.getElementById('btn-copy');
  const cmdText = document.getElementById('cmd-text');
  const offlineBox = document.getElementById('offline-box');
  const toastEl = document.getElementById('toast');

  const extVer = document.getElementById('ext-ver');
  if (extVer && chrome.runtime?.getManifest) {
    extVer.textContent = `v${chrome.runtime.getManifest().version}`;
  }

  let toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.textContent = '';
    }, 2200);
  }

  function renderOffline() {
    statusCard.className = 'status-card is-offline';
    statusText.textContent = 'Server Offline';
    if (acctPill) acctPill.hidden = true;
    valRegion.textContent = '—';
    valCoords.textContent = '—';
    valMode.textContent = '—';
    valScore.textContent = '—';
    offlineBox.hidden = false;
  }

  function renderState(data) {
    if (!data || !data.available) {
      renderOffline();
      return;
    }

    offlineBox.hidden = true;
    if (acctPill) {
      const det = data.detected_account;
      if (det && det.detected && det.label) {
        acctPill.hidden = false;
        acctPill.className = 'acct-pill';
        acctPill.textContent = det.label;
        acctPill.title = `Active account: ${det.label} (${det.slug}) via ${det.method || 'live'}`;
      } else if (det && det.uid_present && !det.bound) {
        acctPill.hidden = false;
        acctPill.className = 'acct-pill is-unbound';
        acctPill.textContent = 'Unbound';
        acctPill.title = 'Unbound in-game login — bind via Paimon Live Guide or web app';
      } else {
        acctPill.hidden = true;
      }
    }
    const anc = data.anchor ? ` · ${data.anchor}` : '';

    if (data.map_loading) {
      statusCard.className = 'status-card is-paused';
      statusText.textContent = 'Loading map…';
    } else if (data.locked) {
      const isMMap = data.mode === 'm_map';
      statusCard.className = isMMap ? 'status-card is-mmap' : 'status-card is-live';
      statusText.textContent = isMMap ? `Map (M)${anc}` : `Live${anc}`;
    } else {
      statusCard.className = 'status-card is-paused';
      if (data.status === 'paused_ui') {
        statusText.textContent = data.reason === 'loading_screen'
          ? 'Loading Screen'
          : data.reason === 'm_map_unconfirmed'
            ? 'Map (M)…'
            : data.screen_label
              ? `Paused · ${data.screen_label}`
              : 'Paused · Unlabeled';
      } else if (data.status === 'game_hidden') {
        statusText.textContent = 'Game Hidden';
      } else {
        statusText.textContent = 'Searching…';
      }
    }

    const mapLabel = data.map_slug || (data.map_id ? `map #${data.map_id}` : '—');
    valRegion.textContent = data.anchor ? `${data.anchor} (${mapLabel})` : mapLabel;

    if (typeof data.x === 'number' && typeof data.y === 'number') {
      valCoords.textContent = `${data.x.toFixed(0)}, ${data.y.toFixed(0)}`;
    } else {
      valCoords.textContent = '—';
    }

    if (data.mode === 'm_map') {
      valMode.textContent = 'M Map';
    } else if (typeof data.heading === 'number') {
      valMode.textContent = `${data.heading.toFixed(0)}° · Minimap`;
    } else if (data.mode === 'minimap') {
      valMode.textContent = 'Minimap';
    } else if (data.screen_label) {
      valMode.textContent = data.screen_label;
    } else {
      valMode.textContent = 'Paused';
    }

    const scoreTxt = typeof data.score === 'number' ? data.score.toFixed(2) : '—';
    const fpsTxt = typeof data.fps === 'number' ? `${data.fps.toFixed(1)} fps` : '—';
    valScore.textContent = `${scoreTxt} · ${fpsTxt}`;
  }

  function poll() {
    chrome.runtime.sendMessage({ type: 'GET_POS' }, (resp) => {
      if (chrome.runtime.lastError || !resp || !resp.ok) {
        renderOffline();
        return;
      }
      renderState(resp.data);
    });
  }

  btnRelock.addEventListener('click', () => {
    chrome.runtime.sendMessage({ type: 'SET_CONFIG', payload: { relock: true } }, (resp) => {
      if (chrome.runtime.lastError || !resp || !resp.ok) {
        showToast('Server is offline');
        return;
      }
      showToast('Forcing relock…');
      setTimeout(poll, 250);
    });
  });

  btnCopy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(cmdText.textContent.trim());
      showToast('Command copied');
    } catch {
      showToast('Copy failed');
    }
  });

  poll();
  setInterval(poll, 1000);
})();
