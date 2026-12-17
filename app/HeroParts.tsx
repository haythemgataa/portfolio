"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import styles from "./Hero.module.css";
import { cloudflareImageUrl, DETAIL_QUALITY } from "./lib/cloudflareImage";
import { PrintSkin, SmoothClip, SmoothSkin, printPaths } from "./smoothCorners";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";
import { useAdvanceHold } from "./useAdvanceHold";
import { keepHeader, navigatesHere } from "./keepHeader";

/** A company's tile: the conversation's tile at the hero's size, its name under the pointer. */
const COMPANY_TILE = printPaths(36, 36, 10, 2);

export const HeroCompanies: React.FC<{ companies: { name: string; tileUrl: string }[] }> = ({ companies }) => {
  if (!companies.length) return null;
  return (
    <div className={styles.companies}>
      <span className={styles.companiesLabel}>Worked with</span>
      <ul className={styles.companyList}>
        {companies.map((company) => (
          <li key={company.name} className={styles.company}>
            <span className={styles.companyTile}>
              <PrintSkin paths={COMPANY_TILE} image={company.tileUrl} />
            </span>
            <span className={styles.companyName}>{company.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

/** How long each picture stays at the front. */
const SLIDE_MS = 4200;

/** How far a press has to travel to count as a swipe rather than a click. */
const SWIPE_PX = 40;

/**
 * Slides this far from the front are on the page; beyond, nothing is rendered at all. Three each
 * side covers the widest window with one to spare, and every one of them carries its picture, loaded
 * eagerly. The spare is the point: on a desktop the second slide out is already at the window's edge,
 * so a picture that only started loading as its slide became second out — which is how it was, with
 * the third slide an empty card — was a blank card sliding into view and fading its picture in. Now
 * a slide is mounted, and its picture fetched, a whole step (4.2s) before it is on screen. That is
 * seven pictures at once rather than five, each at its displayed size; past the front pair they are
 * hinted `low`, so they never compete with the one being looked at.
 */
const MOUNTED_RANGE = 3;

/** A slide's shape is its picture's, kept between these so a tall icon or a panorama stays a card. */
const MIN_RATIO = 0.75;
const MAX_RATIO = 1.8;

/**
 * The heights, in device pixels, a slide's picture is offered at. The slide is anywhere from 164px
 * tall (a phone) to 540px (a tall window) and the screen 1x to 3x, so one size would be either soft
 * or several times too heavy; `sizes` states the slide's width as `Hero.module.css` computes it,
 * and the browser takes the smallest that covers it.
 */
const SLIDE_HEIGHTS = [240, 360, 540, 720, 1080];

export type HeroSlide = { id: string; url: string; width: number; height: number };

/**
 * A picture that arrives this soon after its element mounts was already in the browser's cache —
 * back from the gallery, say — and is shown at once rather than faded in: 400ms of fade on a picture
 * that was already there read as the page loading slowly. With a `srcset` the check at mount cannot
 * do it alone, since even a cached candidate is chosen and decoded a moment later.
 */
const CACHED_MS = 150;

/** Never notifies: the store below only tells a hydrating render from a fresh one. */
const noSubscription = () => () => {};

/**
 * A slide's picture. **One that came in the server's HTML is never hidden**; one mounted later, as
 * the carousel moves or on coming back from the gallery, waits on the card's own ground and fades in
 * once decoded, so it arrives rather than painting in line by line.
 *
 * The split is the fix for the opening picture. Hidden until the script marked it loaded, it was an
 * empty card with JavaScript off, and with it on it waited for hydration, behind the page's whole
 * bundle, however early its bytes had arrived: the largest paint of the opening held back by the
 * script. A picture in the HTML now paints as the browser gets it, without the fade.
 *
 * Whether this element came from the server is read once, on its first render: a hydrating render
 * sees `useSyncExternalStore`'s server snapshot, a fresh mount the client's. The hiding is an
 * attribute set on the element in the ref, during the commit and before the first paint, and taken
 * off on load, so React never renders it and the server's markup and the client's agree.
 */
const SlideImage: React.FC<{ url: string; ratio: number; priority: 'high' | 'auto' | 'low' }> = ({ url, ratio, priority }) => {
  const hydrating = useSyncExternalStore(noSubscription, () => false, () => true);
  const [fromServer] = useState(hydrating);
  const mountedAt = useRef(0);
  const at = (height: number) => cloudflareImageUrl(url, {
    width: Math.ceil(height * ratio),
    height,
    fit: 'cover',
    quality: DETAIL_QUALITY,
    dpr: 1,
  });
  return (
    // eslint-disable-next-line @next/next/no-img-element -- a resized URL from Cloudflare, not next/image's pipeline
    <img
      // Runs once per element, in the commit. A picture that is already complete (back from the
      // gallery, say) is left showing, and so is one from the server's HTML; only a fresh one still
      // on its way waits. `onLoad` cannot be the only check: a cached picture can be complete before
      // React attaches it, and an event that already fired is never heard — the lightbox's lesson.
      ref={(img) => {
        if (!img || mountedAt.current) return;
        mountedAt.current = performance.now();
        if (fromServer || (img.complete && img.naturalWidth)) return;
        img.dataset.waiting = '';
      }}
      className={styles.slideImage}
      src={at(540)}
      srcSet={SLIDE_HEIGHTS.map((height) => `${at(height)} ${Math.ceil(height * ratio)}w`).join(', ')}
      sizes={`(max-width: 480px) calc((100vw - 80px) / 1.8 * ${ratio}), calc((56vh - 240px) * ${ratio})`}
      alt=""
      // Never lazy: the slides out to the sides are moved there by transform, and Safari only starts
      // a lazy picture once it is nearly on screen — the blank card `MOUNTED_RANGE` exists to avoid.
      loading="eager"
      fetchPriority={priority}
      decoding="async"
      draggable={false}
      onLoad={(event) => {
        const img = event.currentTarget;
        if (performance.now() - mountedAt.current < CACHED_MS) img.dataset.instant = '';
        delete img.dataset.waiting;
      }}
      onError={(event) => { delete event.currentTarget.dataset.waiting; }}
    />
  );
};

/**
 * The gallery, in its own order, as a wide carousel: the front picture centred on the column and the
 * ones either side reaching out to the window's edges, each its own shape, sliding along one at a
 * time. The front picture opens the gallery; pressing one beside it brings it forward.
 *
 * **Placed, not laid out.** Each slide sits at the track's centre and is moved by a transform worked
 * out from the shapes between it and the front (`--shift`, in slide heights, and `--gaps`), so a step
 * is every slide's transform changing at once, on the compositor.
 *
 * **Loading.** The front picture is the opening's largest paint, so it is fetched eagerly at high
 * priority and is in the HTML the server sends. The rest are only rendered near the front (see
 * `MOUNTED_RANGE`), and it only moves while it is on screen and the tab is visible, so a reader who
 * never looks at it costs seven pictures, not thirty.
 *
 * It waits under the pointer or keyboard focus, off screen, or in a hidden tab. Under reduced motion
 * it does not advance on its own; a press or a swipe still moves it.
 */
export const HeroSlideshow: React.FC<{ slides: HeroSlide[] }> = ({ slides }) => {
  const size = slides.length;
  const [index, setIndex] = useState(0);
  const { ref: rootRef, running, handlers } = useAdvanceHold<HTMLDivElement>(0.3);
  const reduceMotion = usePrefersReducedMotion();
  const press = useRef<{ x: number; swiped: boolean } | null>(null);
  const ratios = slides.map((slide) => Math.min(MAX_RATIO, Math.max(MIN_RATIO, slide.width / slide.height)));

  useEffect(() => {
    if (size < 2 || !running || reduceMotion) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % size), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [index, size, running, reduceMotion]);

  if (!size) return null;

  /** Signed distance from the front around the loop: 0 is the front, ±1 beside it. */
  const offsetOf = (i: number) => {
    const half = Math.floor(size / 2);
    return ((i - index + size + half) % size) - half;
  };
  /**
   * Where a slide's left edge sits from the track's centre, in slide heights (`shift`) and gaps
   * (`gaps`). The front is centred; the others follow it outwards, each one gap past its neighbour,
   * however wide each is. Every slide is drawn at the front's size; the ones beside it used to be
   * drawn smaller, at 0.82.
   */
  const placeOf = (offset: number) => {
    const at = (k: number) => ratios[(index + k + size) % size];
    if (offset === 0) return { shift: -at(0) / 2, gaps: 0 };
    const side = Math.sign(offset);
    let centre = at(0) / 2 + at(offset) / 2;
    for (let k = 1; k < Math.abs(offset); k += 1) centre += at(side * k);
    return { shift: side * centre - at(offset) / 2, gaps: offset };
  };
  const go = (step: number) => setIndex((i) => (i + step + size) % size);

  return (
    <div
      ref={rootRef}
      className={styles.carousel}
      {...handlers}
      onPointerDown={(event) => { press.current = { x: event.clientX, swiped: false }; }}
      onPointerUp={(event) => {
        const start = press.current;
        if (!start) return;
        const dx = event.clientX - start.x;
        if (Math.abs(dx) > SWIPE_PX) {
          start.swiped = true;
          go(dx < 0 ? 1 : -1);
        }
      }}
    >
      <div className={styles.track}>
        {slides.map((slide, i) => {
          const offset = offsetOf(i);
          if (Math.abs(offset) > MOUNTED_RANGE) return null;
          const { shift, gaps } = placeOf(offset);
          const front = offset === 0;
          return (
            <Link
              key={slide.id}
              href="/gallery"
              // Opening the gallery keeps the header as it is, as the page switch does.
              scroll={false}
              className={styles.slide}
              data-front={front || undefined}
              style={{ '--ratio': ratios[i], '--shift': shift, '--gaps': gaps } as React.CSSProperties}
              tabIndex={front ? 0 : -1}
              aria-hidden={front ? undefined : true}
              aria-label={front ? 'Open the gallery' : undefined}
              draggable={false}
              data-umami-event={front ? 'Gallery opened' : undefined}
              data-umami-event-from={front ? 'hero' : undefined}
              onClick={(event) => {
                // A swipe that ends on a picture is not a press on it; and a picture beside the
                // front one comes forward rather than opening the gallery.
                if (press.current?.swiped || !front) {
                  event.preventDefault();
                  if (!press.current?.swiped && !front) go(offset);
                }
                press.current = null;
                if (navigatesHere(event)) keepHeader('/gallery');
              }}
            >
              {/* The edge is a squircle ring in the slide's 1px border, outside the picture as the
                  gallery's outline is; the face inside is clipped to the matching inner squircle.
                  Neither clip is on the slide, which would take its shadow with it. */}
              <SmoothSkin className={styles.slideSkin} edge />
              <span className={styles.slideFace}>
                <SmoothClip className={styles.slideEdge} />
                <SlideImage
                  url={slide.url}
                  ratio={ratios[i]}
                  priority={i === 0 ? 'high' : Math.abs(offset) <= 1 ? 'auto' : 'low'}
                />
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
};
