import { Wordmark } from '../../components/layout/Logo';
import { ThemeToggle } from '../../components/layout/ThemeToggle';
import { BoardArt } from '../../components/layout/BoardArt';

// Form on the left (440px of calm), a board that builds itself on the right. The art holds no people or names.
export default function AuthLayout({ title, subtitle, children, footer }) {
  return (
    <div className="grid min-h-svh bg-canvas lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-5 py-6 sm:px-12 lg:px-16">
        <div className="flex items-center justify-between">
          <Wordmark />
          <ThemeToggle />
        </div>
        <main id="main" className="my-auto w-full max-w-[400px] py-12">
          <h1 className="font-display text-2xl font-semibold">{title}</h1>
          {subtitle && <p className="mt-2 text-base text-ink-3">{subtitle}</p>}
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-7 text-sm text-ink-3">{footer}</div>}
        </main>
      </div>
      <aside className="tf-canvas relative hidden overflow-hidden border-l border-line-1 bg-surface-1 lg:flex lg:flex-col lg:justify-center lg:gap-10 lg:px-12 xl:px-16" aria-label="What TaskFlow looks like">
        <div className="tf-vignette pointer-events-none absolute inset-0" aria-hidden />
        <p className="font-display relative max-w-[16ch] text-4xl leading-[1.05] font-semibold tracking-[-0.035em]">
          Drag a card. <span className="text-ink-3">Everyone sees it move.</span>
        </p>
        <BoardArt className="relative w-full max-w-[640px] rounded-xl bg-canvas p-3 shadow-window" />
      </aside>
    </div>
  );
}
