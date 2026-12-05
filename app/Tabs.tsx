"use client"

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import StickyFade from "./StickyFade";
import { CvIcon } from "./ActionIcon";
import MessageButton, { MESSAGES_ENABLED } from "./MessageButton";
import styles from "./Tabs.module.css";
import glow from "./EdgeGlow.module.css";

type TabsProps = {
  /**
   * Whether to advertise the gallery. The CV page passes false while the gallery has no
   * media, so visitors are never offered an empty tab; it appears on its own once media
   * is added. The gallery page always passes true, since you are already there.
   */
  showGallery?: boolean,
  /**
   * The downloadable CV, or null when there is none. The layout resolves it on the server, where
   * it can see whether `public/cv.pdf` exists — the button is drawn only if it does, the same
   * honest empty case `hasGalleryItems()` gives the Gallery tab — and hands over a content-hashed
   * URL, since a re-exported PDF at a fixed path is exactly what caches hold on to.
   */
  cv?: { url: string, filename: string } | null,
  /**
   * The address the message dialog offers when sending fails, so a visitor who has written
   * something is never left with nowhere to send it. Read from the contact row's own `mailto:`
   * entry rather than restated.
   */
  contactEmail?: string,
};

/**
 * Top-level navigation between the CV and the gallery. These are separate routes rather
 * than client-side tab state, so each is linkable and statically exported — which means
 * real <a> elements, not role="tab". aria-current marks the active one.
 */
const Tabs: React.FC<TabsProps> = ({ showGallery = true, cv = null, contactEmail }) => {
  const pathname = usePathname();
  // The doc above says the gallery page always passes true. It cannot: the bar is rendered by
  // the shared root layout, which computes `showGallery` once for both routes — so an emptied
  // gallery.json (a supported state) took the bar off /gallery itself, and a visitor arriving
  // from a link got a page with no way back to the CV on it. Being *on* the route is the same
  // answer the prop was meant to carry.
  const showGalleryTab = showGallery || pathname === "/gallery";
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [isStuck, setIsStuck] = useState(false);

  /**
   * The tab that has been clicked but not yet navigated to.
   *
   * `usePathname()` only changes once the router has the new route, so driving the pill
   * straight off it meant the pill sat still for however long that took and then moved. The
   * delay is short on a static export and still long enough to read as the animation being
   * unresponsive — the pointer is already over the other tab by the time anything happens.
   * Starting the travel on the click instead decouples the two: the pill is showing where the
   * reader has asked to go, and the route catches up underneath it.
   */
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [lastPathname, setLastPathname] = useState(pathname);

  // The navigation landed, or went somewhere this tab never asked for (a Back, say) — either
  // way the guess has been superseded and the pathname is the truth again. Discarding it here
  // rather than in an effect is React's documented way to adjust state when an input changes:
  // it re-runs the render immediately with the corrected value, where an effect would let one
  // frame paint with the stale pill first — exactly the flicker this whole mechanism exists to
  // remove. The comparison is against the previous pathname, not against `pendingHref`, so a
  // guess that never arrives is dropped rather than left pointing at a tab nobody is on.
  if (lastPathname !== pathname) {
    setLastPathname(pathname);
    setPendingHref(null);
  }

  const selectedHref = pendingHref ?? pathname;

  // The fade below the bar is only wanted once the bar is actually pinned. A zero-height
  // sentinel sits exactly where the bar's top rests, so it leaving the viewport is the
  // moment the bar sticks. Gating on that keeps the fade from dimming content at rest,
  // which is what previously capped its height at the size of the gap beneath the bar.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) { return }

    const observer = new IntersectionObserver(
      ([entry]) => setIsStuck(!entry.isIntersecting),
      { threshold: 0 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  // **"Home", not "CV".** The label was "CV" and named the *document* where its neighbour names
  // a place — so the pair read as one category label beside one destination, and on `/gallery`
  // the way back was labelled with a genre rather than with somewhere to go. Both are routes, so
  // both are places. It costs the pill nothing: tabs are `flex: 1 1 0`, so the geometry is
  // derived from the count and never from a label's width.
  const tabs = [
    { href: "/", label: "Home" },
    ...(showGalleryTab ? [{ href: "/gallery", label: "Gallery" }] : []),
  ];

  // With only one destination there is nothing to navigate between.
  if (tabs.length < 2) {
    return null;
  }

  const activeIndex = tabs.findIndex(tab => tab.href === selectedHref);

  return (
    <>
      {/* The resting air the pinned bar does not keep. It is the bar's own space — nothing else
          renders it, and About's `margin-bottom` is still 0 — but it is in flow rather than in
          the sticky wrapper's padding, so it scrolls away and the parked band is 56px instead of
          96px. Before the sentinel, or the stick would fire this much early; see `.airTop`. */}
      <div className={styles.airTop} aria-hidden="true" />
      <div ref={sentinelRef} className={styles.sentinel} aria-hidden="true" />
      <div className={styles.sticky} data-stuck={isStuck}>
        <div className={styles.bar}>
          <nav
            className={styles.tabs}
            // "Pages", not "Sections" — which followed from the rename rather than being a separate
            // idea. The CV's own sticky headings are the sections; a bar that switches between two
            // routes announcing itself as section navigation sent a screen reader looking for
            // headings. It was already loose when the tabs read "CV"/"Gallery"; naming them as
            // places made it plainly wrong.
            aria-label="Pages"
            // The two numbers the pill's geometry is derived from. Everything else about it
            // lives in the stylesheet; these are the only parts that depend on runtime state.
            style={{
              '--tab-count': tabs.length,
              '--active-index': Math.max(activeIndex, 0),
            } as React.CSSProperties}>
            {tabs.map(tab => (
              <Link
                key={tab.href}
                href={tab.href}
                className={`${styles.tab} ${glow.ring} ${glow.onBorder}`}
                // Only for clicks that will actually navigate *this* tab. `onClick` runs before
                // next/link decides, and it bails on a modified event — so cmd-clicking Gallery
                // opened a new tab and left this page's pill parked on Gallery with `data-active`
                // there while `aria-current` stayed on CV, for the rest of the session. Nothing
                // resets it either: the reset is keyed on the pathname changing, and it never did.
                onClick={(e) => {
                  if (
                    e.defaultPrevented ||
                    e.button !== 0 ||
                    e.metaKey || e.ctrlKey || e.shiftKey || e.altKey ||
                    tab.href === pathname
                  ) {
                    return;
                  }
                  setPendingHref(tab.href);
                }}
                // `data-active` follows the pill, since it only suppresses the hover colour on
                // whichever tab the pill is covering. `aria-current` follows the real pathname:
                // it is a claim about which page is open, and during the navigation that is
                // still the old one.
                data-active={selectedHref === tab.href}
                aria-current={pathname === tab.href ? "page" : undefined}>
                {tab.label}
              </Link>
            ))}
  
            {/* The travelling pill, and the reason the labels invert *as it passes* rather
                than cross-fading: each cell holds a copy of the whole row — the pill's ground
                and its inverted labels — seen through a window in the shape of one tab. Only
                the window moves, so the pill and the colour flip are the same movement by
                construction and cannot drift apart.
  
                Three nested boxes, each doing one job:
                  pillCell   — static mask, fixed in the shape of its own tab
                  pillWindow — the moving mask, slid to sit over the active tab
                  pillTravel — the row copy, counter-slid so it stays put in the bar
  
                The two masks are what keep the ground inside the pills. Their intersection is
                the travelling pill ∩ the pill shapes — so crossing the gap, the ground is cut
                off at one pill's edge and picks up again at the next, instead of sliding across
                the space between them.
  
                One cell per tab because a single rectangular window cannot be in two places.
                Duplicated text, hence aria-hidden; the real links underneath stay the
                accessible ones. */}
            {activeIndex >= 0 && (
              <span className={styles.pillLayer} aria-hidden="true">
                {tabs.map((cell, cellIndex) => (
                  <span
                    key={cell.href}
                    className={styles.pillCell}
                    style={{ '--cell-index': cellIndex } as React.CSSProperties}>
                    <span className={styles.pillWindow}>
                      <span className={styles.pillTravel}>
                        <span className={styles.pillFill} />
                        {tabs.map(tab => (
                          <span key={tab.href} className={styles.pillLabel}>
                            {tab.label}
                          </span>
                        ))}
                      </span>
                    </span>
                  </span>
                ))}
              </span>
            )}
          </nav>
          {/* The two things a visitor can *do* rather than somewhere to go, beside the places. A
              sibling of the `<nav>`, never inside it: the pill's geometry is measured against the
              nav's box, and the actions are not destinations — see `.tabs`. Each is drawn only when
              it can work: messages once a Turnstile site key is configured, the CV once the file
              exists. */}
          {(MESSAGES_ENABLED || cv) && (
            <div className={styles.actions}>
              {MESSAGES_ENABLED && <MessageButton contactEmail={contactEmail} />}
              {cv && (
                <a
                  className={`${styles.action} ${glow.ring} ${glow.onBorder}`}
                  href={cv.url}
                  // The saved file's name. Without it the browser names the download after the URL's
                  // last segment, `cv.pdf` — a file that says nothing about whose it is in a folder
                  // of other people's CVs, which is where it is going.
                  download={cv.filename}
                >
                  <CvIcon className={styles.actionIcon} />
                  <span className={styles.srOnly}>Download CV (PDF)</span>
                  <span className={styles.actionTip} aria-hidden="true">Download CV</span>
                </a>
              )}
            </div>
          )}
        </div>
      </div>
      {/* A sibling of the bar rather than its `::after`, and that is load-bearing: the CV's
          sticky section headers park inside this band and have to paint over it, which a
          pseudo-element could not allow because the bar's `z-index: 20` makes it a stacking
          context. The bar's own stuck state is passed in rather than observed again — see
          `StickyFade`. */}
      <StickyFade stuck={isStuck} />
      {/* The other half of the resting air, and it has to come after the fade: the fade pins at
          `--sticky-top` and its flow position is whatever follows the wrapper, so a spacer
          between them would delay its pin and expose the band's hard edge. */}
      <div className={styles.airBottom} aria-hidden="true" />
    </>
  );
};

export default Tabs;
