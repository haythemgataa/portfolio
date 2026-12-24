"use client"

import { useEffect } from "react";

/**
 * How far the page scrolls while the opening header turns into the conversation header, when there
 * is no drop to read it from. Normally it is the header's drop (`[data-hero-space]`): the header
 * rises with the page and forms over exactly the distance it rises, so it is formed as it docks.
 */
const MORPH_DISTANCE = 110;

/** The band's rise past the drop, when `--header-band-rise` cannot be read. */
const BAND_RISE = 160;

/**
 * How far into the morph the signature has faded out (`fadeName` in `Hero.module.css`). From there
 * it takes no presses: it is still in the document, lying across the docked header for most of the
 * next 100px of scroll, and invisible there it swallowed presses on the name.
 */
const NAME_GONE = 0.6;

/**
 * How long the opening's drawing takes — the signature, then "Product Designer & Engineer"
 * thickening a letter at a time (`Embolden`), done by about 2.6s — with room over. After it, `<html>`
 * is marked `data-opening-played`, and the two stylesheets drop their entrance animations: a reader
 * coming back from the gallery is shown the finished opening rather than watching it drawn again,
 * which read as the page loading slowly.
 * Their resting states are the finished ones, so dropping the animations changes nothing on screen
 * here. Set after the fact rather than when the page is first left, because React's development
 * double mount would otherwise set it before the first drawing had even started.
 */
const OPENING_MS = 4000;

/**
 * Drives the opening's morph, on `/` and `/gallery` alike. It renders nothing, and it is the
 * layout's, so a page switch leaves it running. It writes the scroll's progress through the drop
 * (0 at the top, 1 once it is covered) to `--hero-p` on the two elements that read it — the header
 * and the signature (`[data-hero-name]`) — which their stylesheets turn into the morph. One number
 * per frame.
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
 * Where they are not supported it also writes `--hero-band`, how far the page's ground has come up
 * behind the docked header over the next `--header-band-rise` of scroll, onto the band and the fade
 * under it (`[data-header-band]`). Where they are, those two are scroll-driven animations as well
 * and this writes nothing for them.
 *
 * **Never on `<html>`, which is where it was.** A custom property is inherited, so a change on the
 * root is a style recalculation of every element in the document — about 1,800 on the home page —
 * on every frame of the morph. Traced on an emulated phone at 4x CPU throttle, that was a 57ms
 * recalc per frame: the header formed at about 15 fps while the page under it scrolled at 60, which
 * is what read as jitter. Written on the two readers, a frame recalculates the header's subtree and
 * the signature's and nothing else.
 *
 * `data-formed` on the header marks the end, for the one thing that should switch rather than
 * fade: the name only behaves like a button once it is visible. `data-faded` on the signature marks
 * where it has gone, so it stops taking presses (`NAME_GONE`). Both also hand their element back
 * from the scroll-driven animations to this value, which draws the same end state: an animation
 * left at its end for the whole read is one threaded WebKit redrew from its start after a page
 * switch (`ChatHeader.module.css`, "The opening's movement").
 */
const HeroMorph: React.FC = () => {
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
    const bands = CSS.supports('animation-timeline: scroll()')
      ? []
      : [...document.querySelectorAll<HTMLElement>('[data-header-band]')];
    // The drop and the rise are measured up front and on resize, never per frame: a read there
    // forces a layout whenever anything else on the page has left one pending.
    let distance = MORPH_DISTANCE;
    let rise = BAND_RISE;
    const measure = () => {
      distance = space?.offsetHeight || MORPH_DISTANCE;
      if (bands.length) {
        rise = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-band-rise')) || BAND_RISE;
      }
    };
    let written = -1;
    let writtenBand = -1;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const p = Math.min(1, Math.max(0, y / distance));
      // Past the opening (and the band's rise) the values hold at 1, so scrolling the rest of the
      // page writes nothing.
      if (p !== written) {
        written = p;
        const value = p.toFixed(4);
        for (const el of readers) el.style.setProperty('--hero-p', value);
        header?.toggleAttribute('data-formed', p >= 0.95);
        name?.toggleAttribute('data-faded', p >= NAME_GONE);
      }
      if (!bands.length) return;
      const band = Math.min(1, Math.max(0, (y - distance) / rise));
      if (band === writtenBand) return;
      writtenBand = band;
      for (const el of bands) el.style.setProperty('--hero-band', band.toFixed(4));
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
      for (const el of bands) el.style.removeProperty('--hero-band');
      header?.removeAttribute('data-formed');
      name?.removeAttribute('data-faded');
    };
  }, []);
  return null;
};

export default HeroMorph;
