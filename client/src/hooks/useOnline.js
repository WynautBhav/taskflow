import { useSyncExternalStore } from 'react';

const subscribe = (notify) => {
  window.addEventListener('online', notify);
  window.addEventListener('offline', notify);
  return () => {
    window.removeEventListener('online', notify);
    window.removeEventListener('offline', notify);
  };
};

// true while the browser reports a connection. Use it to disable writes with an explanation.
export function useOnline() {
  return useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
}
