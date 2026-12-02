import { Link } from 'react-router-dom';
import { Wordmark } from '../components/layout/Logo';
import { buttonStyles } from '../components/ui/Button';
import { Illustration } from '../components/ui/Illustration';

export default function NotFound() {
  return (
    <div className="flex min-h-svh flex-col bg-canvas px-5 py-6 sm:px-10">
      <Wordmark />
      <main id="main" className="my-auto flex max-w-[640px] flex-col items-start py-16">
        <Illustration kind="search" size={96} />
        <p className="mt-6 font-mono text-xs text-ink-3">404</p>
        <h1 className="font-display mt-2 text-4xl leading-[1.05] font-semibold tracking-[-0.035em]">This card is not on the board.</h1>
        <p className="mt-3 max-w-[44ch] text-base text-ink-3">The page you asked for does not exist, or it moved.</p>
        <div className="mt-7 flex flex-wrap items-center gap-3">
          <Link to="/app" className={buttonStyles({ variant: 'flame', size: 'lg' })}>Go to my boards</Link>
          <Link to="/" className={buttonStyles({ variant: 'secondary', size: 'lg' })}>Home page</Link>
        </div>
      </main>
    </div>
  );
}
