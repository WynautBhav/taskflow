// Monoline empty-state art: 1.5px strokes in ink-4, one flame stroke per drawing, drawn from the product's own objects.
// No people, no 3D, no blobs. Decorative, so hidden from assistive tech.
const base = { fill: 'none', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' };
const mute = { ...base, stroke: 'var(--ink-4)' };
const hot = { ...base, stroke: 'var(--flame)' };
const bad = { ...base, stroke: 'var(--bad)' };

const ART = {
  // An empty lane with a dashed slot waiting for a card.
  lane: (
    <>
      <rect x="22" y="14" width="76" height="92" rx="10" {...mute} />
      <path d="M34 30h28" {...mute} />
      <rect x="34" y="42" width="52" height="22" rx="6" strokeDasharray="4 4" {...hot} />
      <rect x="34" y="72" width="52" height="22" rx="6" strokeDasharray="2 5" {...mute} opacity="0.5" />
    </>
  ),
  board: (
    <>
      <rect x="10" y="22" width="30" height="76" rx="8" {...mute} />
      <rect x="45" y="22" width="30" height="76" rx="8" {...mute} />
      <rect x="80" y="22" width="30" height="76" rx="8" strokeDasharray="3 4" {...mute} opacity="0.55" />
      <rect x="15" y="32" width="20" height="14" rx="4" {...mute} />
      <rect x="50" y="32" width="20" height="14" rx="4" {...hot} />
      <path d="M72 70c8 0 6-18 14-18" {...hot} opacity="0" />
    </>
  ),
  calendar: (
    <>
      <rect x="18" y="22" width="84" height="78" rx="10" {...mute} />
      <path d="M18 42h84M40 14v14M80 14v14" {...mute} />
      <path d="M34 58h8M56 58h8M78 58h8M34 74h8M56 74h8" {...mute} />
      <circle cx="82" cy="75" r="8" {...hot} />
    </>
  ),
  chart: (
    <>
      <path d="M20 100h84M20 100V22" {...mute} />
      <path d="M30 84l20-18 18 8 26-34" strokeDasharray="3 5" {...mute} opacity="0.6" />
      <circle cx="94" cy="40" r="4" {...hot} />
    </>
  ),
  inbox: (
    <>
      <path d="M20 66l12-34h56l12 34v26a6 6 0 01-6 6H26a6 6 0 01-6-6V66z" {...mute} />
      <path d="M20 66h26l4 10h20l4-10h26" {...mute} />
      <path d="M60 22v14" {...hot} />
    </>
  ),
  search: (
    <>
      <circle cx="54" cy="54" r="26" {...mute} />
      <path d="M74 74l22 22" {...hot} />
      <path d="M44 54h20" {...mute} opacity="0.6" />
    </>
  ),
  error: (
    <>
      <rect x="22" y="20" width="76" height="80" rx="10" {...mute} />
      <path d="M60 46v22" {...bad} />
      <circle cx="60" cy="80" r="1.2" {...bad} />
      <path d="M36 34h20" {...mute} opacity="0.6" />
    </>
  ),
  people: (
    <>
      <rect x="22" y="30" width="76" height="14" rx="5" {...mute} />
      <rect x="22" y="52" width="76" height="14" rx="5" {...mute} opacity="0.7" />
      <rect x="22" y="74" width="76" height="14" rx="5" strokeDasharray="4 4" {...hot} />
    </>
  ),
};

export function Illustration({ kind = 'lane', size = 112, className }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} className={className} aria-hidden>
      {ART[kind] || ART.lane}
    </svg>
  );
}
