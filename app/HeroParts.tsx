"use client"

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import styles from "./Hero.module.css";
import { cloudflareImageUrl, DETAIL_QUALITY } from "./lib/cloudflareImage";
import { PrintSkin, SmoothClip, SmoothSkin, printPaths } from "./smoothCorners";
import { usePrefersReducedMotion } from "./usePrefersReducedMotion";
import { useAdvanceHold } from "./useAdvanceHold";
import { keepHeader, navigatesHere } from "./keepHeader";
import { createParticleStage, EDGE_DISSOLVE, type ParticleEntry, type ParticleStage } from "./heroParticles";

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

/** Signed distance from the front around the loop: 0 is the front, ±1 beside it. */
const offsetIn = (i: number, index: number, size: number) => {
  const half = Math.floor(size / 2);
  return ((i - index + size + half) % size) - half;
};

/**
 * Where a slide's left edge sits from the track's centre, in slide heights (`shift`) and gaps
 * (`gaps`). The front is centred; the others follow it outwards, each one gap past its neighbour,
 * however wide each is. Every slide is drawn at the front's size; the ones beside it used to be
 * drawn smaller, at 0.82.
 */
const placeIn = (ratios: number[], index: number, offset: number) => {
  const size = ratios.length;
  const at = (k: number) => ratios[(((index + k) % size) + size) % size];
  if (offset === 0) return { shift: -at(0) / 2, gaps: 0 };
  const side = Math.sign(offset);
  let centre = at(0) / 2 + at(offset) / 2;
  for (let k = 1; k < Math.abs(offset); k += 1) centre += at(side * k);
  return { shift: side * centre - at(offset) / 2, gaps: offset };
};

/**
 * Which pictures the grain dissolve takes. The carousel is whole in the middle and ends in one
 * picture coming apart on each side, the same number of pictures whole on either side of the front:
 * as many as fit on the window with `EDGE_ROOM` to spare, so long as the picture past them still
 * shows at least `EDGE_SHOWN` of itself — a picture coming apart as a sliver at the window's edge
 * reads as a picture cut off, not as one coming apart. Everything further out is gone.
 *
 * In practice the gallery's pictures are wide, and the front and the two beside it already span a
 * laptop's window, so on most windows only the front is whole and the pictures beside it are the
 * ones coming apart; on a phone, where they only peek in, they still are. A gallery of narrower
 * pictures on a wide window keeps more of them whole.
 */
const MAX_WHOLE = 2;
const EDGE_ROOM = 16;
const EDGE_SHOWN = 0.5;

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
  const ratios = useMemo(
    () => slides.map((slide) => Math.min(MAX_RATIO, Math.max(MIN_RATIO, slide.width / slide.height))),
    [slides],
  );

  useEffect(() => {
    if (size < 2 || !running || reduceMotion) return;
    const timer = window.setTimeout(() => setIndex((i) => (i + 1) % size), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [index, size, running, reduceMotion]);

  // The grain dissolve (`heroParticles.ts`): a WebGL canvas over the track, made once, that draws
  // the pictures at the carousel's two ends coming apart. Where it cannot be made the CSS fade on
  // `.carousel` stays, as it is before this runs and without JavaScript. A resize settles before it
  // is measured again (`layout`), since which pictures fit on the window can change with it.
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<ParticleStage | null>(null);
  const [layout, setLayout] = useState(0);
  // Layout effects, both of them, so a slide mounted by a step is told what it is before it is
  // painted: a slide arriving gone would otherwise show whole for a frame.
  useLayoutEffect(() => {
    const root = rootRef.current;
    const canvas = canvasRef.current;
    if (!root || !canvas) return;
    let stage: ParticleStage | null = null;
    const stop = () => {
      stage?.destroy();
      stage = null;
      stageRef.current = null;
      delete root.dataset.particles;
    };
    stage = createParticleStage(canvas, stop);
    if (!stage) return;
    stageRef.current = stage;
    root.dataset.particles = '';
    let timer = 0;
    const observer = new ResizeObserver(() => {
      stage?.resize();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLayout((n) => n + 1), 120);
    });
    observer.observe(root);
    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      stop();
    };
  }, [rootRef, size]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const root = rootRef.current;
    const track = trackRef.current;
    if (!stage || !root || !track || !size) return;
    const height = track.offsetHeight;
    const gap = parseFloat(getComputedStyle(root).getPropertyValue('--slide-gap')) || 0;
    const box = track.getBoundingClientRect();
    const centre = box.left + box.width / 2;
    const reach = Math.min(centre, document.documentElement.clientWidth - centre);
    const mounted = new Set(slides.map((_, i) => offsetIn(i, index, size)));
    // A picture's two edges from the centre, inner and outer, on its own side.
    const span = (offset: number) => {
      const { shift, gaps } = placeIn(ratios, index, offset);
      const left = height * shift + gap * gaps;
      const right = left + height * ratios[(((index + offset) % size) + size) % size];
      return offset < 0 ? { inner: -right, outer: -left } : { inner: left, outer: right };
    };
    const shown = (offset: number) => {
      const { inner, outer } = span(offset);
      return Math.min(1, Math.max(0, (reach - inner) / (outer - inner)));
    };
    let whole = 0;
    for (let r = MAX_WHOLE; r >= 1 && !whole; r -= 1) {
      const fits = [-1, 1].every((side) => {
        for (let k = 1; k <= r; k += 1) {
          if (!mounted.has(side * k) || span(side * k).outer > reach - EDGE_ROOM) return false;
        }
        return mounted.has(side * (r + 1)) && shown(side * (r + 1)) >= EDGE_SHOWN;
      });
      if (fits) whole = r;
    }
    const targetOf = (offset: number) => {
      const distance = Math.abs(offset);
      if (distance <= whole) return 0;
      return distance === whole + 1 && shown(offset) > 0 ? EDGE_DISSOLVE : 1;
    };
    const order = new Map(slides.map((slide, i) => [slide.id, i]));
    const entries: ParticleEntry[] = [];
    for (const element of track.querySelectorAll<HTMLElement>('[data-slide]')) {
      const i = order.get(element.dataset.slide ?? '');
      if (i === undefined) continue;
      const offset = offsetIn(i, index, size);
      entries.push({ id: slides[i].id, element, target: targetOf(offset), side: offset < 0 ? -1 : 1 });
    }
    stage.update(entries, {
      instant: reduceMotion,
      settled: document.documentElement.hasAttribute('data-opening-played'),
    });
  }, [rootRef, slides, ratios, index, size, layout, reduceMotion]);

  if (!size) return null;

  const offsetOf = (i: number) => offsetIn(i, index, size);
  const placeOf = (offset: number) => placeIn(ratios, index, offset);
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
              data-slide={slide.id}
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
        <canvas ref={canvasRef} className={styles.particles} aria-hidden />
      </div>
    </div>
  );
};
