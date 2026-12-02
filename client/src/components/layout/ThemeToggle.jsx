import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { IconButton } from '../ui/Button';

const root = () => document.documentElement;
const listeners = new Set();
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const read = () => (root().getAttribute('data-theme') === 'light' ? 'light' : 'dark');

export function setTheme(theme) {
  root().setAttribute('data-theme', theme);
  try {
    localStorage.setItem('tf-theme', theme);
  } catch {
    /* private mode: the choice just lasts for this visit */
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root()).getPropertyValue('--canvas').trim());
  listeners.forEach((fn) => fn());
}

export const useTheme = () => useSyncExternalStore(subscribe, read, () => 'dark');

// Switches instantly (no animation: a colour swap is not a moment worth watching).
export function ThemeToggle({ className }) {
  const theme = useTheme();
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <IconButton label={`Switch to ${next} theme`} onClick={() => setTheme(next)} className={className}>
      {theme === 'dark' ? <Sun className="size-4" strokeWidth={1.75} /> : <Moon className="size-4" strokeWidth={1.75} />}
    </IconButton>
  );
}
