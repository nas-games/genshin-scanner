const BASE_URL = 'http://127.0.0.1:8765';
const ERR_LOG_INTERVAL_MS = 30000;
let lastErrLogAt = 0;

function getExtVersion() {
  try {
    return chrome.runtime?.getManifest?.()?.version || 'unknown';
  } catch {
    return 'unknown';
  }
}

function logWarnRateLimited(...args) {
  const now = Date.now();
  if (now - lastErrLogAt >= ERR_LOG_INTERVAL_MS) {
    lastErrLogAt = now;
    console.debug('[Live Map Sync]', ...args);
  }
}

async function callLocal(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3500);
  try {
    const headers = {
      ...(options.headers || {}),
      'X-LMS-Extension-Version': getExtVersion(),
    };
    const resp = await fetch(`${BASE_URL}${path}`, {
      ...options,
      headers,
      signal: controller.signal,
      cache: 'no-store',
    });
    const text = await resp.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : {};
    } catch {
      data = { raw: text };
    }
    if (!resp.ok) {
      logWarnRateLimited('HTTP', resp.status, 'on', path);
      return { ok: false, error: `HTTP ${resp.status}`, data };
    }
    return { ok: true, data };
  } catch (err) {
    const message = String(err?.message || err);
    logWarnRateLimited('Local request failed:', path, message);
    return { ok: false, error: message };
  } finally {
    clearTimeout(timer);
  }
}

function sendHeartbeat() {
  callLocal('/api/live-health').catch(() => {});
}

function updateBadge(result) {
  try {
    if (!chrome.action) return;
    if (!result || !result.ok || !result.data || !result.data.available) {
      chrome.action.setBadgeText({ text: 'OFF' });
      chrome.action.setBadgeBackgroundColor({ color: '#475569' });
      return;
    }
    const data = result.data;
    if (data.locked && data.mode === 'm_map') {
      chrome.action.setBadgeText({ text: 'M' });
      chrome.action.setBadgeBackgroundColor({ color: '#b58938' });
    } else if (data.locked) {
      chrome.action.setBadgeText({ text: 'ON' });
      chrome.action.setBadgeBackgroundColor({ color: '#0d9488' });
    } else {
      chrome.action.setBadgeText({ text: '' });
    }
  } catch {
    // Ignore badge update errors during service-worker wake/teardown
  }
}

chrome.runtime.onInstalled.addListener(() => {
  sendHeartbeat();
});

chrome.runtime.onStartup?.addListener(() => {
  sendHeartbeat();
});

// Announce extension presence once on service-worker wake.
sendHeartbeat();

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (!msg || !msg.type) {
    return false;
  }

  let promise = null;
  if (msg.type === 'GET_POS') {
    promise = callLocal('/api/live-pos').then((res) => {
      updateBadge(res);
      return res;
    });
  } else if (msg.type === 'SET_CONFIG') {
    promise = callLocal('/api/live-config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(msg.payload || {}),
    });
  } else {
    return false;
  }

  promise.then((res) => {
    try {
      sendResponse(res);
    } catch {
      // Ignore sendResponse errors if sender tab closed mid-request
    }
  });
  return true; // keep message channel open for async response
});
