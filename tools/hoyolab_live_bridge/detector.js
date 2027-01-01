(() => {
  // Read-only presence handshake for the Teyvat Archive web app (local & GitHub Pages).
  const getInfo = () => {
    try {
      const m = chrome.runtime && chrome.runtime.getManifest ? chrome.runtime.getManifest() : null;
      return {
        installed: true,
        version: m?.version || 'unknown',
        name: m?.short_name || m?.name || 'Live Map Sync',
      };
    } catch {
      return { installed: true, version: 'unknown', name: 'Live Map Sync' };
    }
  };

  const announce = (id = null) => {
    const info = getInfo();
    try {
      if (document.documentElement) {
        document.documentElement.dataset.lmsExtension = info.version;
      }
    } catch {
      // Ignore DOM access errors on restricted frames.
    }
    try {
      window.postMessage(
        {
          source: 'teyvat-live-ext',
          type: 'EXT_PRESENT',
          id,
          ...info,
        },
        window.location.origin,
      );
    } catch {
      // Ignore postMessage failures during navigation.
    }
  };

  announce();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => announce(), { once: true });
  }

  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== 'teyvat-live-page' || msg.type !== 'PING_EXT') return;
    announce(msg.id ?? null);
  });
})();
