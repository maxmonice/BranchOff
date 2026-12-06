/** Device-local interface and behaviour preferences. Shared by the side panel and the service worker. */
export type ThemePref = 'system' | 'light' | 'dark' | 'mono';
export type Density = 'comfortable' | 'compact';

export interface Settings {
  theme: ThemePref;
  density: Density;
  reduceMotion: boolean;
  /** ON: the side panel is available on every website. OFF: only on ChatGPT tabs. */
  panelEverywhere: boolean;
  /** New branches start with "continue in ChatGPT" ticked. */
  defaultChat: boolean;
}

export const KEY = 'branchoff:settings';
export const THEME_MIRROR = 'branchoff:theme'; // localStorage copy so the first paint needs no async read

export const DEFAULT_SETTINGS: Settings = { theme: 'system', density: 'comfortable', reduceMotion: false, panelEverywhere: true, defaultChat: true };

const THEMES: ThemePref[] = ['system', 'light', 'dark', 'mono'];

/** Never trust stored data: unknown or malformed values fall back to the defaults. */
export function sanitizeSettings(raw: unknown): Settings {
  const r = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  return {
    theme: THEMES.includes(r.theme as ThemePref) ? (r.theme as ThemePref) : DEFAULT_SETTINGS.theme,
    density: r.density === 'compact' ? 'compact' : 'comfortable',
    reduceMotion: r.reduceMotion === true,
    panelEverywhere: r.panelEverywhere !== false, // anything but an explicit false keeps today's behaviour
    defaultChat: r.defaultChat !== false,
  };
}

export async function loadSettings(): Promise<Settings> {
  return sanitizeSettings((await chrome.storage.local.get(KEY))[KEY]);
}

export async function saveSettings(s: Settings): Promise<void> {
  try { localStorage.setItem(THEME_MIRROR, s.theme); } catch { /* not available in workers */ }
  await chrome.storage.local.set({ [KEY]: s });
}
