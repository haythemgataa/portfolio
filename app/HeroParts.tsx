"use client"

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import styles from "./Hero.module.css";
import { cloudflareImageUrl, DETAIL_QUALITY } from "./lib/cloudflareImage";
import { PrintSkin, SmoothClip, SmoothSkin, printPaths } from "./smoothCorners";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";
import { useAdvanceHold } from "./useAdvanceHold";

/**
 * How far the page scrolls while the opening header turns into the conversation header, when there
 * is no drop to read it from. Normally it is the header's drop (`[data-hero-space]`): the header
 * rises with the page and forms over exactly the distance it rises, so it is formed as it docks.
 */
const MORPH_DISTANCE = 110;

/**
 * Drives that morph. It renders nothing: it writes the scroll's progress through the distance above
 * (0 at the top, 1 once it is covered) to `--hero-p` on the two elements that read it — the header
 * and the hero's signature (`[data-hero-name]`) — which their stylesheets turn into the morph. One
 * number per frame.
 *
 * **What moves is not on this clock where the engine has a better one.** This value reaches the
 * page a frame after the compositor has scrolled it, and the segments and the CV rise against the
 * docking header fast enough for that frame to show as a shake. So the parts that move — the print,
 * the avatar's slot, the name, the segments and the CV, and the signature's fade — are also
 * scroll-driven CSS animations over the same drop (`ChatHeader.module.css`, "The opening's
 * movement"), which the compositor runs at the offset it draws. Where they are supported this value
 * draws the rest — the capsule's surface, the colours, outlines and shadows, the print's corner and
 * mask — and everywhere else it draws all of it.
 *
 * **Never on `<html>`, which is where it was.** A custom property is inherited, so a change on the
 * root is a style recalculation of every element in the document — about 1,800 on the home page —
 * on every frame of the morph. Traced on an emulated phone at 4x CPU throttle, that was a 57ms
 * recalc per frame: the header formed at about 15 fps while the page under it scrolled at 60, which
 * is what read as jitter. Written on the two readers, a frame recalculates the header's subtree and
 * the signature's and nothing else.
 *
 * `data-formed` on the header marks the end, for the one thing that should switch rather than
 * fade: the name only behaves like a button once it is visible.
 */
/**
 * How long the opening's drawing takes — the signature, then the shimmer across "Product Designer
 * & Engineer" — with room over. After it, `<html>` is marked `data-opening-played`, and the two
 * stylesheets drop their entrance animations: a reader coming back from the gallery is shown the
 * finished opening rather than watching it drawn again, which read as the page loading slowly.
 * Their resting states are the finished ones, so dropping the animations changes nothing on screen
 * here. Set after the fact, not when the page is left, because React's development double mount
 * would otherwise set it before the first drawing had even started.
 */
const OPENING_MS = 4000;

export const HeroMorph: React.FC = () => {
  useEffect(() => {
    const played = window.setTimeout(() => {
      document.documentElement.dataset.openingPlayed = '';
    }, OPENING_MS);
    return () => window.clearTimeout(played);
  }, []);

  useEffect(() => {
    const header = document.querySelector<HTMLElement>('[data-chat-header]');
    const name = document.querySelector<HTMLElement>('[data-hero-name]');
    const readers = [header, name].filter((el): el is HTMLElement => el !== null);
    const space = document.querySelector<HTMLElement>('[data-hero-space]');
    // The drop is measured up front and on resize, never per frame: a read there forces a layout
    // whenever anything else on the page has left one pending.
    let distance = MORPH_DISTANCE;
    const measure = () => { distance = space?.offsetHeight || MORPH_DISTANCE; };
    let written = -1;
    let frame = 0;
    const update = () => {
      frame = 0;
      const p = Math.min(1, Math.max(0, window.scrollY / distance));
      // Past the opening the value holds at 1, so scrolling the rest of the page writes nothing.
      if (p === written) return;
      written = p;
      const value = p.toFixed(4);
      for (const el of readers) el.style.setProperty('--hero-p', value);
      if (header) header.toggleAttribute('data-formed', p >= 0.95);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const onResize = () => {
      measure();
      onScroll();
    };
    measure();
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      cancelAnimationFrame(frame);
      for (const el of readers) el.style.removeProperty('--hero-p');
      header?.removeAttribute('data-formed');
    };
  }, []);
  return null;
};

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
 * side covers the widest window with one to spare. Only the nearer two each side carry their
 * picture (`LOADED_RANGE`), so a picture starts loading two steps before it reaches the front — about
 * eight seconds — and the carousel never asks for more than five at once, however long the gallery.
 */
const MOUNTED_RANGE = 3;
const LOADED_RANGE = 2;

/** A slide's shape is its picture's, kept between these so a tall icon or a panorama stays a card. */
const MIN_RATIO = 0.75;
const MAX_RATIO = 1.8;

/**
 * How large a picture beside the front one is drawn. Smaller than the front, so the front reads as
 * the subject and the others as the rest of the reel; `.slide` scales about each picture's centre,
 * and `placeOf` sums the *scaled* widths, so the gaps between pictures stay even.
 */
const SIDE_SCALE = 0.82;

/**
 * The heights, in device pixels, a slide's picture is offered at. The slide is anywhere from 164px
 * tall (a phone) to 540px (a tall window) and the screen 1x to 3x, so one size would be either soft
 * or several times too heavy; `sizes` states the slide's width as `Hero.module.css` computes it,
 * and the browser takes the smallest that covers it.
 */
const SLIDE_HEIGHTS = [240, 360, 540, 720, 1080];

export type HeroSlide = { id: string; url: string; width: number; height: number };

/** A slide's picture, fading in once it has decoded so a cold load is the card's own ground first. */
/**
 * A picture that arrives this soon after its element mounts was already in the browser's cache —
 * back from the gallery, say — and is shown at once rather than faded in: 400ms of fade on a picture
 * that was already there read as the page loading slowly. With a `srcset` the check at mount cannot
 * do it alone, since even a cached candidate is chosen and decoded a moment later.
 */
const CACHED_MS = 150;

const SlideImage: React.FC<{ url: string; ratio: number; eager: boolean; priority: boolean }> = ({ url, ratio, eager, priority }) => {
  const [loaded, setLoaded] = useState(false);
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
      // A cached picture can be complete before React attaches `onLoad`, and an event that already
      // fired is never heard — the lightbox's lesson — so the ref checks first. It also marks it
      // loaded on the element directly: this runs in the commit, before the first paint, so a
      // picture that is already there (back from the gallery, say) shows at once instead of
      // fading in from nothing for 400ms, which read as the page loading slowly.
      ref={(img) => {
        if (!img) return;
        mountedAt.current ||= performance.now();
        if (!img.complete || !img.naturalWidth) return;
        img.dataset.loaded = '';
        setLoaded(true);
      }}
      className={styles.slideImage}
      data-loaded={loaded || undefined}
      src={at(540)}
      srcSet={SLIDE_HEIGHTS.map((height) => `${at(height)} ${Math.ceil(height * ratio)}w`).join(', ')}
      sizes={`(max-width: 480px) calc((100vw - 80px) / 1.8 * ${ratio}), calc((56vh - 240px) * ${ratio})`}
      alt=""
      loading={eager ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      draggable={false}
      onLoad={(event) => {
        if (performance.now() - mountedAt.current < CACHED_MS) event.currentTarget.dataset.instant = '';
        setLoaded(true);
      }}
      onError={() => setLoaded(true)}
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
 * never looks at it costs five pictures, not thirty.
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
   * Where a slide's unscaled box sits, from the track's centre, in slide heights (`shift`) and gaps
   * (`gaps`), and how large it is drawn. The front is centred at full size. A picture beside it is
   * centred where its *scaled* width puts it, so scaling it about its centre leaves exactly one gap
   * between neighbours, however wide each is.
   */
  const placeOf = (offset: number) => {
    const at = (k: number) => ratios[(index + k + size) % size];
    if (offset === 0) return { shift: -at(0) / 2, gaps: 0, scale: 1 };
    const side = Math.sign(offset);
    let centre = at(0) / 2 + (SIDE_SCALE * at(offset)) / 2;
    for (let k = 1; k < Math.abs(offset); k += 1) centre += SIDE_SCALE * at(side * k);
    return { shift: side * centre - at(offset) / 2, gaps: offset, scale: SIDE_SCALE };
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
          const { shift, gaps, scale } = placeOf(offset);
          const front = offset === 0;
          return (
            <Link
              key={slide.id}
              href="/gallery"
              className={styles.slide}
              data-front={front || undefined}
              style={{ '--ratio': ratios[i], '--shift': shift, '--gaps': gaps, '--scale': scale } as React.CSSProperties}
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
              }}
            >
              {/* The edge is a squircle ring in the slide's 1px border, outside the picture as the
                  gallery's outline is; the face inside is clipped to the matching inner squircle.
                  Neither clip is on the slide, which would take its shadow with it. */}
              <SmoothSkin className={styles.slideSkin} edge />
              <span className={styles.slideFace}>
                <SmoothClip className={styles.slideEdge} />
                {Math.abs(offset) <= LOADED_RANGE && (
                  <SlideImage url={slide.url} ratio={ratios[i]} eager={Math.abs(offset) <= 1} priority={i === 0} />
                )}
              </span>
            </Link>
          );
        })}
      </div>
    </div>
  );
};
