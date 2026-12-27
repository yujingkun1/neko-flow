/* global browser, chrome */
const api = typeof browser !== 'undefined' ? browser : chrome;
const DEFAULT_PORT = 17879;

async function settings() {
  const value = await api.storage.local.get({ token: '', port: DEFAULT_PORT, enabled: true });
  return { token: String(value.token || ''), port: Number(value.port) || DEFAULT_PORT, enabled: value.enabled !== false };
}

function hostname(url) {
  if (!url || !/^https?:\/\//i.test(url)) return '';
  try {
    const parsed = new URL(url);
    const value = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return value && value.length <= 253 ? value : '';
  } catch (_) {
    return '';
  }
}

async function report(tab) {
  const { token, port, enabled } = await settings();
  const domain = hostname(tab && tab.url);
  if (!enabled || !token || !domain) return;
  try {
    await fetch(`http://127.0.0.1:${port}/v1/browser-domain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Neko-Flow-Token': token },
      body: JSON.stringify({ domain })
    });
  } catch (_) {
    // Neko Flow may be closed. The next tab event retries without queuing URLs.
  }
}

async function reportActive(windowId) {
  const query = windowId === undefined ? { active: true, lastFocusedWindow: true } : { active: true, windowId };
  const tabs = await api.tabs.query(query);
  if (tabs && tabs[0]) await report(tabs[0]);
}

api.runtime.onInstalled.addListener(() => { void reportActive(); });
api.runtime.onStartup.addListener(() => { void reportActive(); });
api.tabs.onActivated.addListener((info) => { void reportActive(info.windowId); });
api.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.status === 'complete' || changeInfo.url) void report(tab);
});
api.windows.onFocusChanged.addListener((windowId) => {
  if (windowId !== api.windows.WINDOW_ID_NONE) void reportActive(windowId);
});
api.runtime.onMessage.addListener((message) => {
  if (message && message.type === 'report-active') void reportActive();
});
