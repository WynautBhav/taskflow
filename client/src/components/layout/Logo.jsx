import { Link } from 'react-router-dom';

// Three lanes of work, the last one moving: the product's mark. Colours come from tokens, so it follows the theme.
export function LogoMark({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <rect width="32" height="32" rx="8" style={{ fill: 'var(--ink)' }} />
      <rect x="7" y="8" width="5" height="16" rx="2" style={{ fill: 'var(--on-ink)', opacity: 0.35 }} />
      <rect x="13.5" y="8" width="5" height="11" rx="2" style={{ fill: 'var(--on-ink)', opacity: 0.65 }} />
      <rect x="20" y="8" width="5" height="7" rx="2" style={{ fill: 'var(--flame)' }} />
    </svg>
  );
}

export function Wordmark({ to = '/', className = '' }) {
  return (
    <Link to={to} className={`inline-flex items-center gap-2.5 text-ink ${className}`} aria-label="TaskFlow home">
      <LogoMark />
      <span className="font-display text-[17px] font-semibold tracking-[-0.03em]">TaskFlow</span>
    </Link>
  );
}
