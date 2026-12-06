import { useCallback, useEffect, useState } from 'react';
import { sanitizeDraft } from '../../services/context';
import { DRAFT_KEY, type BranchDraft } from '../../types/messages';

/** The pending selection sent from ChatGPT (kept in session storage until used or cancelled). */
export function useDraft() {
  const [draft, setDraft] = useState<BranchDraft | null>(null);

  useEffect(() => {
    void chrome.storage.session.get(DRAFT_KEY).then((r) => setDraft(sanitizeDraft(r[DRAFT_KEY])));
    const onChange = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'session' && DRAFT_KEY in changes) setDraft(sanitizeDraft(changes[DRAFT_KEY]!.newValue));
    };
    chrome.storage.onChanged.addListener(onChange);
    return () => chrome.storage.onChanged.removeListener(onChange);
  }, []);

  const clear = useCallback(() => {
    setDraft(null);
    void chrome.storage.session.remove(DRAFT_KEY);
  }, []);

  return { draft, clear };
}
