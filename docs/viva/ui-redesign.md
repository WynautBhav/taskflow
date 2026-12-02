# Viva: UI redesign (WP4)

## 5 questions and short answers

**1. Why one token file, and how does the light theme work?**
Every colour lives in `client/src/index.css` as a CSS variable (surfaces, text, borders, flame, status). Dark is the default; `<html data-theme="light">` redefines the same variable names. Components only use token classes like `bg-surface-2` or `text-ink-3`, so a theme switch changes no component code. A tiny inline script in `index.html` sets the theme before the first paint so there is no flash. Old names (`bg-panel`, `text-muted`) are kept as aliases so screens written earlier did not break.

**2. Why are borders and shadows built from white at low opacity?**
On a dark surface a solid grey border looks heavy and a big shadow cannot be seen. A hairline of the text colour at 5 to 13 percent opacity sits on any surface and gets lighter or darker with it. Depth comes from a one pixel highlight on the top edge and a ring, and real shadows are kept for floating things (popovers, a dragged card).

**3. How do you keep the motion fast and safe?**
Only `transform` and `opacity` animate (the GPU does it, no layout work). UI motion is 200 ms or less with a strong ease-out curve; the task drawer (300 ms) and dialogs are the longer ones. Nothing opened with the keyboard animates (the command palette is instant). Hover effects only run where a real hover exists. Under `prefers-reduced-motion` slides and scales turn into a short fade. There is no `transition: all` and no ease-in.

**4. How does the app avoid fake data and still look good when it is empty?**
There is no sample content at runtime. An empty page teaches: Home asks you to create the first board (inline form) or join with a code; an empty lane shows a dashed slot with a `Ctrl K` hint; every list has a skeleton while loading and an error state with retry. The landing page and login art are drawings built from the same parts, with generic task titles and no people or names, and they say they are illustrations.

**5. Why use `oklch` and a hash for avatar and label colours?**
A person's or label's colour is a number from 0 to 360. In `oklch` the same lightness and chroma gives every hue equal visual weight, so no label is too bright or too dim. Lightness comes from the theme (dark chips are light text on a dim fill, light chips the reverse), so contrast holds in both themes without choosing colours by hand.

## emil review-animations checklist (run on the finished code)
See the table at the end of this file once the final pass is complete.

| # | Standard (emil review-animations) | Result | Where |
|---|---|---|---|
| 1 | Every animation is justified | pass | Dialogs, drawer, popovers, toasts, press feedback, the arriving card and the replay glide have a purpose; the landing art is explanation (marketing only) |
| 2 | Frequency-appropriate, nothing on keyboard actions | pass | `.tf-palette { animation: none !important }`; no animation on `/`, `Ctrl K`, `Esc`, `J/K` paths; the landing palette demo types itself once, the real one never animates |
| 3 | Responsive easing, no ease-in | pass | `grep ease-in` finds only `--ease-in-out` (on-screen movement: the landing card) and the skeleton pulse; UI uses `--ease-out` `cubic-bezier(0.23,1,0.32,1)` or `--ease-drawer` |
| 4 | Sub-300 ms UI | pass | Popover 160/110, overlay 160, dialog 220/160, hover 140-150, drawer 300 in / 220 out (documented exception); toasts are Sonner's own |
| 5 | Origin and physical correctness | pass | `.rr-pop` uses `--radix-popper-transform-origin`; no `scale(0)` (entrances start at 0.96-0.98 with opacity); dialog stays centred |
| 6 | Interruptible | pass | Hover, press, toggles and tab changes are CSS transitions; one-shot keyframes only for entrances and the replay/remote glide |
| 7 | GPU-only properties | pass after fix | Found and fixed two layout animations (flow strip `flex-grow`, checklist progress `width`); cursors moved from `left/top` to `translate3d`; remaining animated properties are transform, opacity, colour and box-shadow |
| 8 | Accessibility | pass | `prefers-reduced-motion` turns slides and scales into a 120 ms fade, stops pulses and the landing loop; hover lifts are inside `@media (hover:hover)`; `prefers-reduced-transparency` swaps blur for a solid surface |
| 9 | Asymmetric enter/exit | pass | Open is slower than close for every overlay (300/220, 220/160, 160/110) and the press is 100 ms in, 150 ms out |
| 10 | Cohesion | pass | One curve family, one set of durations, dashboards stay crisp; the only expressive motion is first-run and landing |

Verdict: approve. Known limit: the task drawer has no swipe-to-dismiss gesture on phones (close button, overlay tap and Esc work).
