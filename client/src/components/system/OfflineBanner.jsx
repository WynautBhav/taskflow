import { WifiOff } from 'lucide-react';
import { useOnline } from '../../hooks/useOnline';

// A thin strip across the top while the browser has no connection. Mounted once in main.jsx.
// Boards open from the last saved copy; screens that write should read useOnline() and disable their buttons.
export default function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-x-0 top-0 z-[100] flex items-center justify-center gap-2 bg-warn-bg px-4 pb-1.5 pt-[max(0.375rem,env(safe-area-inset-top))] text-[13px] font-medium text-warn transition-[opacity,transform] duration-150 ease-[var(--ease-out)] starting:-translate-y-full starting:opacity-0 motion-reduce:transition-none"
    >
      <WifiOff size={14} aria-hidden />
      <span>Offline: showing saved boards, changes paused.</span>
    </div>
  );
}
