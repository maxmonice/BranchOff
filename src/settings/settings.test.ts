import { describe, expect, it, vi } from 'vitest';
import { panelAllowed, isChatGpt } from '../background/panel';
import { DEFAULT_SETTINGS, sanitizeSettings } from './store';
import { resolveTheme } from './theme';

describe('settings', () => {
  it('defaults keep the current behaviour, and garbage in storage falls back safely', () => {
    expect(sanitizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(DEFAULT_SETTINGS.panelEverywhere).toBe(true);
    expect(sanitizeSettings({ theme: 'neon', density: 'x', panelEverywhere: 'no', reduceMotion: 1 })).toEqual({ ...DEFAULT_SETTINGS });
  });
  it('only an explicit false turns the panel off', () => {
    expect(sanitizeSettings({ panelEverywhere: false }).panelEverywhere).toBe(false);
    expect([undefined, null, 0, 'false'].map((v) => sanitizeSettings({ panelEverywhere: v }).panelEverywhere)).toEqual([true, true, true, true]);
  });
  it('all four themes survive a round trip', () => {
    for (const theme of ['system', 'light', 'dark', 'mono'] as const) expect(sanitizeSettings({ theme }).theme).toBe(theme);
  });
  it('resolves system to the OS theme and leaves the explicit ones alone', () => {
    expect([resolveTheme('system', true), resolveTheme('system', false), resolveTheme('mono', false), resolveTheme('light', true)]).toEqual(['dark', 'light', 'mono', 'light']);
  });
});

describe('side panel availability', () => {
  it('ON: every page, including ones without a URL (new tab, restricted pages)', () => {
    for (const u of ['https://www.youtube.com/watch?v=x', 'https://www.facebook.com/', 'https://chatgpt.com/c/abc', 'chrome://extensions', undefined]) expect(panelAllowed(true, u)).toBe(true);
  });
  it('OFF: only chatgpt.com, any page on it', () => {
    expect(['https://chatgpt.com/', 'https://chatgpt.com/c/abc'].map((u) => panelAllowed(false, u))).toEqual([true, true]);
    for (const u of ['https://www.youtube.com/', 'https://reddit.com/', 'https://chatgpt.com.evil.example/', 'https://evil.example/?https://chatgpt.com/', 'chrome://extensions', undefined]) expect(panelAllowed(false, u)).toBe(false);
    expect(isChatGpt('not a url')).toBe(false);
  });
});

describe('applying the setting through the Side Panel API', () => {
  const run = async (panelEverywhere: boolean) => {
    const calls: unknown[] = [];
    const tabs = [{ id: 1, url: 'https://chatgpt.com/c/a' }, { id: 2, url: 'https://www.youtube.com/' }, { id: 3, url: undefined }];
    vi.stubGlobal('chrome', {
      storage: { local: { get: async () => ({ 'branchoff:settings': { panelEverywhere } }) } },
      tabs: { query: async () => tabs },
      action: { setTitle: async () => {} },
      sidePanel: { setOptions: async (o: unknown) => void calls.push(o) },
    });
    const { applyEverywhere } = await import('../background/panel');
    await applyEverywhere();
    vi.unstubAllGlobals();
    return calls;
  };
  it('OFF: default disabled, only the ChatGPT tab enabled', async () => {
    expect(await run(false)).toEqual([
      { path: 'sidepanel.html', enabled: false },
      { tabId: 1, path: 'sidepanel.html', enabled: true },
      { tabId: 2, path: 'sidepanel.html', enabled: false },
      { tabId: 3, path: 'sidepanel.html', enabled: false },
    ]);
  });
  it('ON again: default and every tab enabled (tab-specific "off" is overridden)', async () => {
    const calls = (await run(true)) as { enabled: boolean }[];
    expect(calls).toHaveLength(4);
    expect(calls.every((c) => c.enabled)).toBe(true);
  });
});
