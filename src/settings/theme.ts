import type { Settings, ThemePref } from './store';

export type Resolved = 'light' | 'dark' | 'mono';
const dark = () => matchMedia('(prefers-color-scheme: dark)');

export const resolveTheme = (pref: ThemePref, systemDark: boolean): Resolved => (pref === 'system' ? (systemDark ? 'dark' : 'light') : pref);

/** Sets the theme and interface preferences on <html>; every colour in the app comes from tokens keyed on these. */
export function applySettings(s: Pick<Settings, 'theme' | 'density' | 'reduceMotion'>, root: HTMLElement = document.documentElement) {
  root.dataset.theme = resolveTheme(s.theme, dark().matches);
  root.dataset.density = s.density;
  root.dataset.motion = s.reduceMotion ? 'reduced' : 'full';
}

/** Re-applies when the OS theme flips while "System default" is selected. Returns an unsubscribe. */
export function followSystem(get: () => Settings): () => void {
  const mq = dark();
  const on = () => get().theme === 'system' && applySettings(get());
  mq.addEventListener('change', on);
  return () => mq.removeEventListener('change', on);
}
