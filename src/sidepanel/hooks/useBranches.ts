import { useCallback, useEffect, useRef, useState } from 'react';
import { type StoredState } from '../../storage/schema';
import { loadState, updateState } from '../../storage/store';

/**
 * Loads stored state and exposes `mutate`, which re-reads storage, applies a pure
 * update and saves it under the shared storage lock (the background worker writes too).
 * On failure the error is shown and the previous state is kept.
 */
export function useBranches() {
  const [state, setState] = useState<StoredState | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Set when stored data could not be read at all. Never replaced by an empty state, so nothing can be overwritten. */
  const [loadError, setLoadError] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const reload = useCallback(async () => {
    try {
      setState(await loadState());
      setLoadError(null);
    } catch (e) {
      setLoadError((e as Error).message);
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void reload();
    // The background worker writes synced messages; refresh when storage changes.
    const onChange = (_: unknown, area: string) => area === 'local' && void reload();
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, [reload]);

  /** Resolves true if the change was saved. */
  const mutate = useCallback((update: (s: StoredState) => StoredState): Promise<boolean> => {
    const run = queue.current.then(async () => {
      try {
        const next = await updateState(update);
        setState(next);
        setError(null);
        return true;
      } catch (e) {
        setError((e as Error).message);
        return false;
      }
    });
    queue.current = run;
    return run;
  }, []);

  return { state, error, loadError, retry: reload, dismissError: () => setError(null), mutate };
}
