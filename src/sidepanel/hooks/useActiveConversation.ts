import { useEffect, useState } from 'react';
import { conversationUrlOf } from '../../utils/url';

/** Conversation URL of the active tab in this window, or null if it isn't a ChatGPT conversation. */
export function useActiveConversation(): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () =>
      chrome.tabs.query({ active: true, currentWindow: true }).then(
        ([tab]) => setUrl(conversationUrlOf(tab?.url)),
        () => setUrl(null),
      );
    void refresh();
    chrome.tabs.onActivated.addListener(refresh);
    chrome.tabs.onUpdated.addListener(refresh);
    return () => {
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.tabs.onUpdated.removeListener(refresh);
    };
  }, []);

  return url;
}
