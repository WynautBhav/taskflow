import { useEffect, useRef, useState } from 'react';
import { useLive } from '../../stores/liveStore';
import { firstName } from '../../lib/format';

// Other people's pointers: a 12px arrow in their own hue with a name pill. Stale ones fade out.
export function Cursors() {
  const cursors = useLive((s) => s.cursors);
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 2000);
    return () => clearInterval(t);
  }, []);
  // Pointers are placed with a transform in pixels (compositor only), so track the surface size.
  const box = useRef(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const now = Date.now();
  return (
    <div ref={box} className="pointer-events-none absolute inset-0 z-40 overflow-hidden" aria-hidden>
      {Object.entries(cursors).map(([id, c]) => {
        const stale = now - c.at > 8000;
        return (
          <div
            key={id}
            className="absolute top-0 left-0 will-change-transform transition-[transform,opacity] duration-100 ease-linear"
            style={{ transform: `translate3d(${c.x * size.w}px, ${c.y * size.h}px, 0)`, opacity: stale ? 0 : 1, '--h': c.hue ?? 200 }}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" className="-translate-x-[2px] -translate-y-[1px] drop-shadow-[0_1px_2px_var(--shadow-ink)]" style={{ fill: 'oklch(var(--cursor-l) var(--cursor-c) var(--h))' }}>
              <path d="M4 3 L19 11 L12 13 L9 20 Z" stroke="var(--canvas)" strokeWidth="1.6" strokeLinejoin="round" />
            </svg>
            <span className="hue-solid absolute top-3.5 left-3 rounded-full px-2 py-0.5 text-2xs font-semibold whitespace-nowrap text-flame-ink">{firstName(c.name)}</span>
          </div>
        );
      })}
    </div>
  );
}
