(() => {
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== 'teyvat-live-page' || !msg.id) return;

    if (!chrome.runtime || !chrome.runtime.id) {
      window.postMessage(
        {
          source: 'teyvat-live-ext',
          id: msg.id,
          ok: false,
          error: 'Extension reloaded — refresh tab',
        },
        window.location.origin,
      );
      return;
    }

    try {
      chrome.runtime.sendMessage(
        { type: msg.type, payload: msg.payload || null },
        (response) => {
          const lastErr = chrome.runtime.lastError;
          if (lastErr) {
            window.postMessage(
              {
                source: 'teyvat-live-ext',
                id: msg.id,
                ok: false,
                error: lastErr.message || 'extension error',
              },
              window.location.origin,
            );
            return;
          }
          window.postMessage(
            {
              source: 'teyvat-live-ext',
              id: msg.id,
              ok: Boolean(response?.ok),
              data: response?.data ?? null,
              error: response?.error ?? null,
            },
            window.location.origin,
          );
        },
      );
    } catch (err) {
      window.postMessage(
        {
          source: 'teyvat-live-ext',
          id: msg.id,
          ok: false,
          error: String(err?.message || err),
        },
        window.location.origin,
      );
    }
  });
})();
