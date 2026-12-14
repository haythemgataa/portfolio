"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./StickyFade.module.css";

/**
 * The band content dissolves into as it scrolls under the top of the page.
 *
 * Three callers with three different ideas of when to show it:
 *
 * - **`ChatHeader` asks for it to `rise`**: it comes up with the scroll over the stretch after the
 *   header docks, as the band behind the header does, rather than switching on. On the scroll's own
 *   clock where the engine has one; elsewhere `HeroMorph` writes how far it has come onto it
 *   (`--hero-band`, found by `data-header-band`), so this needs no state at all.
 * - **The CV's tab bar on the Studio's canvas passes `stuck` in.** It already computes its own stuck
 *   state for its own band, so a second observer here would be a second answer to a question
 *   already answered.
 * - **A case study leaves both out** and this observes for itself. There is no bar on that route,
 *   so nothing else needs to know, and the alternative was making the layout carry an effect for
 *   a purely visual detail.
 *
 * Extracted from `Tabs.module.css` when the case study needed the same band: the ramp is nine
 * transcribed stops, and two copies of it would drift in exactly the way that is hard to see.
 */
const StickyFade: React.FC<{ stuck?: boolean; rise?: boolean }> = ({ stuck, rise = false }) => {
  const controlled = stuck !== undefined || rise;
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [observed, setObserved] = useState(false);

  useEffect(() => {
    if (controlled) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => setObserved(!entry.isIntersecting),
      { threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [controlled]);

  return (
    <>
      {!controlled && <div ref={sentinelRef} className={styles.sentinel} aria-hidden="true" />}
      <div
        className={styles.fade}
        data-stuck={rise ? undefined : controlled ? stuck : observed}
        data-rise={rise || undefined}
        data-header-band={rise ? '' : undefined}
        aria-hidden="true"
      />
    </>
  );
};

export default StickyFade;
