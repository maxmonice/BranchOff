import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { DEFAULT_SETTINGS, KEY, loadSettings, sanitizeSettings, saveSettings, type Settings } from '../../settings/store';
import { applySettings, followSystem } from '../../settings/theme';

interface Ctx { settings: Settings; loaded: boolean; update: (patch: Partial<Settings>) => void }
const SettingsContext = createContext<Ctx>({ settings: DEFAULT_SETTINGS, loaded: false, update: () => {} });
export const useSettings = () => useContext(SettingsContext);

/** Loads, persists and applies preferences. Changes apply immediately and stay in sync across panel windows. */
export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState(false);
  const ref = useRef(settings);
  ref.current = settings;

  useEffect(() => {
    void loadSettings().then((s) => { setSettings(s); setLoaded(true); });
    const onChange = (c: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && KEY in c) setSettings(sanitizeSettings(c[KEY]!.newValue));
    };
    chrome.storage.onChanged.addListener(onChange);
    const stop = followSystem(() => ref.current);
    return () => { chrome.storage.onChanged.removeListener(onChange); stop(); };
  }, []);

  useEffect(() => applySettings(settings), [settings]);

  const update = useCallback((patch: Partial<Settings>) => {
    const next = sanitizeSettings({ ...ref.current, ...patch });
    setSettings(next); // optimistic: the UI never waits on storage
    ref.current = next;
    void saveSettings(next);
  }, []);

  const value = useMemo(() => ({ settings, loaded, update }), [settings, loaded, update]);
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
}
