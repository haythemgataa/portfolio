"use client";

import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";

/** How many stars can be lit at once. Each one is reused: when its blink ends it moves to another
 *  dot and waits a while before lighting again, so this is a ceiling, not a count. With the rests
 *  below, two or three are lit at any moment: the night is mostly still, and a star is an event. */
const POOL = 8;

/** A star's whole life — rising, holding, and going out — and the dark spell before the next. */
const TWINKLE_MS: [number, number] = [1800, 3200];
const REST_MS: [number, number] = [2500, 9000];

/** How bright a star gets. Under full: a dot catching the light rather than a lamp coming on. */
const PEAK_OPACITY = 0.7;

const between = ([lo, hi]: [number, number]) => lo + Math.random() * (hi - lo);

type NightStarsProps = {
  /** The dot grid itself: the field the stars are positioned in. */
  className: string,
  starClassName: string,
};

/**
 * The night footer's dot grid, and the stars that light some of its dots.
 *
 * **A star is a dot of the grid lighting up, not a mark of its own.** Each one is placed on a dot's
 * centre — the grid is anchored at the field's top-left corner, so a centre is half a pitch in from
 * it plus whole pitches — which is why the field and the stars are one element here: the grid's
 * geometry is the stars' coordinate system. The grid covers the whole footer, so a star can be
 * anywhere in it.
 *
 * **Random, and genuinely so rather than staggered.** A fixed set of stars on long loops at offset
 * delays reads as random for a minute and as a pattern after that — the same dot, at the same
 * beat. So each star is placed afresh for every blink, at a random dot, after a random rest. The
 * animations are the Web Animations API on `opacity` and `transform` only, so they run on the
 * compositor, and a finished one is what places the next.
 *
 * **Only while the footer is on screen.** An observer on the `<footer>` starts and stops them, so
 * nothing blinks for the whole length of a page nobody has scrolled to the end of. The same
 * observer marks the footer `data-asleep` while it is off screen, which pauses the glow's breathing
 * (see `.glowMirror`): one watcher for the night's motion rather than two.
 *
 * Under reduced motion nothing is lit and nothing breathes: the dots are there and still. The
 * server renders the pool unlit, so with no script the sky is simply the grid.
 */
export default function NightStars({ className, starClassName }: NightStarsProps) {
  const field = useRef<HTMLDivElement>(null);
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const el = field.current;
    const footer = el?.closest("footer");
    if (!el || !footer || reduced) return;

    const stars = Array.from(el.children) as HTMLElement[];
    const live = new Set<Animation>();
    const rests = new Set<ReturnType<typeof setTimeout>>();
    let running = false;

    const light = (star: HTMLElement) => {
      if (!running) return;
      const pitch = parseFloat(getComputedStyle(el).getPropertyValue("--dot-pitch")) || 18;
      const cols = Math.floor(el.clientWidth / pitch);
      const rows = Math.floor(el.clientHeight / pitch);
      if (cols < 1 || rows < 1) return;
      const col = Math.floor(Math.random() * cols);
      const row = Math.floor(Math.random() * rows);
      star.style.left = `${(col + 0.5) * pitch}px`;
      star.style.top = `${(row + 0.5) * pitch}px`;
      // One in ten is a bright one, a little larger; the rest stay close to the dot's own size.
      const peak = Math.random() < 0.1 ? 1.35 : 0.85 + Math.random() * 0.2;
      // One blink: up quickly, a moment at full, and a slower fade out. It had a dip and a second
      // rise on the way down, meant as a flicker, and it read as every star blinking twice.
      const animation = star.animate(
        [
          { opacity: 0, transform: "scale(0.3)" },
          { opacity: PEAK_OPACITY, transform: `scale(${peak})`, offset: 0.3 },
          { opacity: PEAK_OPACITY, transform: `scale(${peak})`, offset: 0.42 },
          { opacity: 0, transform: "scale(0.4)" },
        ],
        { duration: between(TWINKLE_MS), easing: "ease-in-out" },
      );
      live.add(animation);
      animation.onfinish = () => {
        live.delete(animation);
        rest(star);
      };
    };

    const rest = (star: HTMLElement) => {
      if (!running) return;
      const timer = setTimeout(() => {
        rests.delete(timer);
        light(star);
      }, between(REST_MS));
      rests.add(timer);
    };

    const start = () => {
      if (running) return;
      running = true;
      stars.forEach(rest);
    };

    const stop = () => {
      running = false;
      live.forEach((animation) => animation.cancel());
      live.clear();
      rests.forEach(clearTimeout);
      rests.clear();
    };

    const observer = new IntersectionObserver(([entry]) => {
      footer.toggleAttribute("data-asleep", !entry.isIntersecting);
      if (entry.isIntersecting) start();
      else stop();
    });
    observer.observe(footer);

    return () => {
      observer.disconnect();
      stop();
      footer.removeAttribute("data-asleep");
    };
  }, [reduced]);

  return (
    <div ref={field} className={className}>
      {Array.from({ length: POOL }, (_, i) => (
        <span key={i} className={starClassName} />
      ))}
    </div>
  );
}
