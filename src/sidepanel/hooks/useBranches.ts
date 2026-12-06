import { useCallback, useEffect, useRef, useState } from 'react';
import { emptyState, type StoredState } from '../../storage/schema';
import { loadState, saveState } from '../../storage/store';

/**
 * Loads stored state and exposes `mutate`, which re-reads storage, applies a pure
 * update and saves it (serialised, so rapid actions never overwrite each other).
 * On failure the error is shown and the previous state is kept.
 */
export function useBranches() {
  const [state, setState] = useState<StoredState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const reload = useCallback(async () => {
    try {
      setState(await loadState());
    } catch (e) {
      setError((e as Error).message);
      setState((s) => s ?? emptyState());
    }
  }, []);

  useEffect(() => {
    void reload();
    // Other extension contexts (e.g. the content script later) may write too.
    const onChange = (_: unknown, area: string) => area === 'local' && void reload();
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, [reload]);

  /** Resolves true if the change was saved. */
  const mutate = useCallback((update: (s: StoredState) => StoredState): Promise<boolean> => {
    const run = queue.current.then(async () => {
      try {
        const next = update(await loadState());
        await saveState(next);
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

  return { state, error, dismissError: () => setError(null), mutate };
}
