"use client"

import { useEffect, useRef, useState } from "react";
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
 * The heights, in device pixels, a slide's picture is offered at. The slide is anywhere from 164px
 * tall (a phone) to 540px (a tall window) and the screen 1x to 3x, so one size would be either soft
 * or several times too heavy; `sizes` states the slide's width as `Hero.module.css` computes it,
 * and the browser takes the smallest that covers it.
 */
const SLIDE_HEIGHTS = [240, 360, 540, 720, 1080];

export type HeroSlide = { id: string; url: string; width: number; height: number };

/**
 * The side fade as a pixel dissolve. The fade is `.carousel`'s own gradient — solid across
 * `SOLID_HEIGHTS` slide heights either side of the centre, nothing at the window's edges — worked
 * out per square of `DISSOLVE_GRAIN` CSS pixels, and each square is then either kept or dropped
 * against a fixed noise: kept where the noise is under the fade, so squares go one by one, more of
 * them the further out. That is mixed with the plain fade, so a kept square is not quite solid and
 * a dropped one not quite gone, and the mix leans on the squares only towards the window's edge:
 * `DISSOLVE_STRENGTH` times the square of how far the fade has gone. Across the whole fade at 0.5
 * the squares were a checkerboard over the darker pictures beside the front one; this way the
 * pictures nearest the front only fade, and the dissolve is where they are already going. The
 * average is always the gradient's, so the fade keeps its shape.
 *
 * Drawn on a canvas one pixel per square and handed to CSS as the mask (`.carousel[data-dissolve]`),
 * scaled back up with `image-rendering: pixelated`: about 2ms to draw, and a data URL of 22 KB at
 * 1440px wide, 61 KB at 2560, held in memory and never downloaded. The noise is keyed to a square's place from the centre, not from the window's edge,
 * so resizing the window grows or trims the pattern rather than reshuffling it.
 *
 * It only exists where there is a fade to break up: on a phone the front picture's solid stretch
 * runs past both edges, and below `DISSOLVE_MIN` of fade the squares would be too few to read.
 */
const DISSOLVE_GRAIN = 4;
const DISSOLVE_STRENGTH = 0.6;
const DISSOLVE_MIN = 64;
const SOLID_HEIGHTS = 1.15;

/** A fixed value in [0, 1) for each square: an integer hash, so the pattern is the same every time. */
const noise = (x: number, y: number) => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

/** The dissolve for a carousel of this size, as an image and the size to draw it at; null for none. */
function dissolveMask(width: number, height: number, slideHeight: number) {
  const fadeWidth = width / 2 - slideHeight * SOLID_HEIGHTS;
  if (fadeWidth < DISSOLVE_MIN) return null;
  // An even number of columns, so the centre falls between two of them and the squares sit the same
  // way round it on both sides.
  const half = Math.ceil(width / 2 / DISSOLVE_GRAIN);
  const columns = half * 2;
  const rows = Math.ceil(height / DISSOLVE_GRAIN);
  const canvas = document.createElement('canvas');
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const image = context.createImageData(columns, rows);
  for (let column = 0; column < columns; column += 1) {
    const fromCentre = column - half;
    const fromEdge = width / 2 - Math.abs((fromCentre + 0.5) * DISSOLVE_GRAIN);
    const fade = Math.min(1, Math.max(0, fromEdge / fadeWidth));
    const mix = DISSOLVE_STRENGTH * (1 - fade) ** 2;
    for (let row = 0; row < rows; row += 1) {
      const kept = noise(fromCentre, row) < fade ? 1 : 0;
      const alpha = (1 - mix) * fade + mix * kept;
      image.data[(row * columns + column) * 4 + 3] = Math.round(alpha * 255);
    }
  }
  context.putImageData(image, 0, 0);
  return {
    url: canvas.toDataURL(),
    width: columns * DISSOLVE_GRAIN,
    height: rows * DISSOLVE_GRAIN,
  };
}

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
  const trackRef = useRef<HTMLDivElement>(null);
  const ratios = slides.map((slide) => Math.min(MAX_RATIO, Math.max(MIN_RATIO, slide.width / slide.height)));

  useEffect(() => {
    if (size < 2 || !running || reduceMotion) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % size), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [index, size, running, reduceMotion]);

  // The dissolve, drawn for the carousel's size and drawn again when that changes. Written straight
  // onto the element, which React leaves alone: it is a few kilobytes of image, and nothing renders
  // from it. A resize is drawn once it settles; the first draw is at once.
  useEffect(() => {
    const root = rootRef.current;
    const track = trackRef.current;
    if (!root || !track) return;
    const wide = window.matchMedia('(min-width: 481px)');
    let timer = 0;
    let drawn = '';
    const draw = () => {
      timer = 0;
      const width = root.offsetWidth;
      const height = root.offsetHeight;
      const slideHeight = track.offsetHeight;
      const key = `${wide.matches} ${width} ${height} ${slideHeight}`;
      if (key === drawn) return;
      drawn = key;
      const mask = wide.matches ? dissolveMask(width, height, slideHeight) : null;
      if (!mask) {
        delete root.dataset.dissolve;
        root.style.removeProperty('--dissolve');
        root.style.removeProperty('--dissolve-size');
        return;
      }
      root.style.setProperty('--dissolve', `url("${mask.url}")`);
      root.style.setProperty('--dissolve-size', `${mask.width}px ${mask.height}px`);
      root.dataset.dissolve = '';
    };
    const queue = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(draw, drawn ? 120 : 0);
    };
    const observer = new ResizeObserver(queue);
    observer.observe(root);
    wide.addEventListener('change', queue);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      wide.removeEventListener('change', queue);
    };
  }, [rootRef, size]);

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
      <div ref={trackRef} className={styles.track}>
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
