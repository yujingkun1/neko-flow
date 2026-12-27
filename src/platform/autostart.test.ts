import { describe, expect, it } from 'vitest';
import { getAutostartCapabilities, setAutostart } from './autostart';

describe('autostart bridge', () => {
  it('reports a safe unsupported capability in browser preview', async () => {
    const capabilities = await getAutostartCapabilities();
    expect(capabilities.supported).toBe(false);
    expect(capabilities.enabled).toBe(false);
    expect(capabilities.reason).toContain('浏览器');
  });

  it('does not try to mutate host startup settings from browser preview', async () => {
    await expect(setAutostart(true)).rejects.toThrow('浏览器');
  });
});
