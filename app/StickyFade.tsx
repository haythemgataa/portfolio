"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./StickyFade.module.css";

/**
 * The band content dissolves into as it scrolls under the top of the page.
 *
 * Two callers with two different ideas of when to show it:
 *
 * - **`ChatHeader` asks for it to `rise`**: it comes up with the scroll over the stretch after the
 *   header docks, as the band behind the header does, rather than switching on. On the scroll's own
 *   clock where the engine has one; elsewhere `HeroMorph` writes how far it has come onto it
 *   (`--hero-band`, found by `data-header-band`), so this needs no state at all.
 * - **A case study leaves it out** and this observes for itself. There is no bar on that route,
 *   so nothing else needs to know, and the alternative was making the layout carry an effect for
 *   a purely visual detail.
 *
 * One component for both because the ramp is nine transcribed stops, and two copies of it would drift in exactly the way that is hard to see.
 */
const StickyFade: React.FC<{ rise?: boolean }> = ({ rise = false }) => {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [observed, setObserved] = useState(false);

  useEffect(() => {
    if (rise) return;
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => setObserved(!entry.isIntersecting),
      { threshold: 0 }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [rise]);

  return (
    <>
      {!rise && <div ref={sentinelRef} className={styles.sentinel} aria-hidden="true" />}
      <div
        className={styles.fade}
        data-stuck={rise ? undefined : observed}
        data-rise={rise || undefined}
        data-header-band={rise ? '' : undefined}
        aria-hidden="true"
      />
    </>
  );
};

export default StickyFade;
