/* global browser, chrome */
const api = typeof browser !== 'undefined' ? browser : chrome;
const token = document.getElementById('token');
const port = document.getElementById('port');
const enabled = document.getElementById('enabled');
const status = document.getElementById('status');

async function load() {
  const value = await api.storage.local.get({ token: '', port: 17879, enabled: true });
  token.value = value.token || '';
  port.value = value.port || 17879;
  enabled.checked = value.enabled !== false;
}
document.getElementById('save').addEventListener('click', async () => {
  await api.storage.local.set({ token: token.value.trim(), port: Number(port.value) || 17879, enabled: enabled.checked });
  status.textContent = '已保存';
  setTimeout(() => { status.textContent = ''; }, 2000);
  try { await api.runtime.sendMessage({ type: 'report-active' }); } catch (_) { /* service worker will retry */ }
});
void load();
