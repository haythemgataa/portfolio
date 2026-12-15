"use client"

import { useLayoutEffect, type RefObject } from "react";

/**
 * Narrows a bubble of wrapped text to its widest line, the way a chat draws one.
 *
 * CSS cannot do this. A box sized to its content is as wide as the content would be on one line,
 * capped by what is available; once the text wraps, the box keeps the cap, however short the lines
 * it wrapped into. So a two-line message sat in a bubble as wide as a bubble is allowed to be, with
 * the space where its first line ended left empty — and Safari's `text-wrap: pretty`, which evens
 * the lines out, made them shorter still and the gap wider.
 *
 * Measured, then written: the bubble is set back to the width the browser gives it, the right edge
 * of every word, tile and decorated inline in it is read, and its width becomes the widest line's.
 * Word by word rather than a whole text node at a time, because in `pre-wrap` the space before a
 * soft break hangs past the line and would be counted as part of it.
 *
 * Narrowing is a search, not a single step, because of Safari. Its `text-wrap: pretty` weighs the
 * whole paragraph and does not keep the fewest lines: given a width, it re-breaks the paragraph for
 * an even rag, and at the widest line's own width that is very often one line more. So each bubble
 * keeps two widths, the narrowest known to hold its line count and the widest known to add a line,
 * and is probed between them: first at its widest line, which is all Chromium ever needs (its
 * `pretty` only weighs the last lines and keeps their number), then halving. A width that holds is
 * measured again, since the breaks it chose may leave a shorter widest line still. It never ends
 * taller than it started.
 *
 * It gives up on anything that is not text in paragraphs — a link card, a row of pictures — whose
 * width is not a line's. Everything absolutely positioned (the skin, the tail, the time pinned to
 * the corner) is not in the lines and is skipped.
 *
 * All bubbles are done together, one layout per round however many there are: the probes of every
 * bubble written, then every bubble read. On mount (in a microtask, so a commit's bubbles are one
 * batch, before the frame is painted), when the column's width changes, and when a font arrives,
 * since the lines were measured in whatever face was standing in.
 */
export function useFitWidth(
  bubbleRef: RefObject<HTMLElement | null>,
  /** An ancestor as wide as the space the bubble may take, whatever the bubble's own width. */
  frameRef: RefObject<HTMLElement | null>,
  enabled = true,
  /**
   * Anything the bubble's lines change with after it is first drawn — a reader's message gains its
   * time and check once delivered, which takes room on the last line. A new value fits it again:
   * set back to the browser's width and narrowed afresh, before the frame is painted.
   */
  revision?: string,
) {
  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    const frame = frameRef.current;
    if (!enabled || !bubble || !frame) return;
    register(bubble, frame);
    return () => unregister(bubble, frame);
  }, [bubbleRef, frameRef, enabled, revision]);
}

/** Elements laid out as blocks that still hold only lines of text. */
const TEXT_BLOCKS = new Set(["P", "UL", "OL", "LI", "BLOCKQUOTE"]);
/** Elements drawn as one box, measured whole like a word. */
const REPLACED = new Set(["img", "svg", "video", "canvas", "picture", "iframe", "input", "button"]);

const frames = new Map<Element, { bubbles: Set<HTMLElement>; width: number }>();
const frameOf = new Map<HTMLElement, HTMLElement>();
const pending = new Set<HTMLElement>();
let observer: ResizeObserver | null = null;
let scheduled = false;
let fontsWatched = false;

function register(bubble: HTMLElement, frame: HTMLElement) {
  observer ??= new ResizeObserver(onResize);
  let entry = frames.get(frame);
  if (!entry) {
    entry = { bubbles: new Set(), width: -1 };
    frames.set(frame, entry);
    observer.observe(frame);
  }
  entry.bubbles.add(bubble);
  frameOf.set(bubble, frame);
  if (!fontsWatched && typeof document !== "undefined" && document.fonts) {
    fontsWatched = true;
    document.fonts.addEventListener("loadingdone", refitAll);
  }
  request(bubble);
}

function unregister(bubble: HTMLElement, frame: HTMLElement) {
  pending.delete(bubble);
  frameOf.delete(bubble);
  bubble.style.width = "";
  const entry = frames.get(frame);
  if (!entry) return;
  entry.bubbles.delete(bubble);
  if (entry.bubbles.size) return;
  frames.delete(frame);
  observer?.unobserve(frame);
}

function request(bubble: HTMLElement) {
  pending.add(bubble);
  if (scheduled) return;
  scheduled = true;
  queueMicrotask(flush);
}

function refitAll() {
  for (const entry of frames.values()) entry.bubbles.forEach(request);
}

function onResize(entries: ResizeObserverEntry[]) {
  for (const { target, contentRect } of entries) {
    const entry = frames.get(target);
    if (!entry || Math.abs(contentRect.width - entry.width) < 1) continue;
    entry.width = contentRect.width;
    entry.bubbles.forEach((bubble) => pending.add(bubble));
  }
  // Already after layout and before paint: fitting here keeps a resize from showing a frame with
  // the old widths.
  if (pending.size) flush();
}

/** A bubble being narrowed: the widths it has been probed at, in border-box pixels. */
type Search = {
  bubble: HTMLElement;
  /** Its height at the width the browser gave it, which no narrowing may exceed. */
  height: number;
  /** That width. */
  natural: number;
  /** The narrowest width known to keep that height. */
  holds: number;
  /** The widest width known to add a line, or 0. */
  breaks: number;
  /** Where to look next, or null once it is found. */
  probe: number | null;
};

/** Enough for Safari's halving to reach a pixel from a column's width; Chromium needs one. */
const MAX_ROUNDS = 12;

function flush() {
  scheduled = false;
  const bubbles = [...pending].filter((bubble) => bubble.isConnected);
  pending.clear();
  if (!bubbles.length) return;

  for (const bubble of bubbles) bubble.style.width = "";
  // The widths of the frames these bubbles are measured against, so the observer's first report of
  // each is not taken for a change. Only theirs: another frame may have changed with its report
  // still to come.
  for (const bubble of bubbles) {
    const frame = frameOf.get(bubble);
    const entry = frame && frames.get(frame);
    if (entry) entry.width = frame.clientWidth;
  }

  const searches: Search[] = [];
  for (const bubble of bubbles) {
    const probe = measure(bubble);
    if (probe == null) continue;
    const natural = parseFloat(getComputedStyle(bubble).width);
    searches.push({ bubble, height: bubble.offsetHeight, natural, holds: natural, breaks: 0, probe });
  }

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const active = searches.filter((search) => search.probe != null);
    if (!active.length) break;
    for (const { bubble, probe } of active) bubble.style.width = `${probe}px`;
    for (const search of active) {
      const probe = search.probe as number;
      if (search.bubble.offsetHeight > search.height + 1) {
        search.breaks = probe;
        search.probe = halve(search);
        continue;
      }
      search.holds = probe;
      // Held: the breaks at this width may leave the widest line shorter than the width. Null when
      // they do not, which is the end of it.
      const tighter = measure(search.bubble);
      search.probe = tighter == null ? null : tighter > search.breaks ? tighter : halve(search);
    }
  }

  for (const { bubble, natural, holds } of searches) {
    bubble.style.width = holds < natural - 0.5 ? `${holds}px` : "";
  }
}

/** The middle of what is left to try, or null when that is under a pixel. */
function halve({ holds, breaks }: Search): number | null {
  return holds - breaks > 1 ? Math.ceil((holds + breaks) / 2) : null;
}

/** The width the bubble takes with its widest line, or null when it already does. */
function measure(bubble: HTMLElement): number | null {
  const style = getComputedStyle(bubble);
  // The used width, unrounded and untransformed (the bubbles are `border-box`, so it is the whole
  // box), where `offsetWidth` would round it.
  const width = parseFloat(style.width);
  const box = bubble.getBoundingClientRect();
  if (!width || !box.width) return null;
  // The opening scales a message in from 0.98, and every rect read here is a drawn one: dividing by
  // the scale gives back layout pixels.
  const scale = box.width / width;
  const start = (parseFloat(style.borderLeftWidth) || 0) + (parseFloat(style.paddingLeft) || 0);
  const end = (parseFloat(style.borderRightWidth) || 0) + (parseFloat(style.paddingRight) || 0);
  const left = box.left + start * scale;

  let right = -Infinity;
  const range = document.createRange();
  const reach = (rect: DOMRect, after = 0) => {
    if (rect.width || rect.height) right = Math.max(right, rect.right + after * scale);
  };

  const walk = (node: Node): boolean => {
    for (const child of node.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = (child as Text).data;
        for (const word of text.matchAll(/\S+/g)) {
          const at = word.index ?? 0;
          range.setStart(child, at);
          range.setEnd(child, at + word[0].length);
          for (const rect of range.getClientRects()) reach(rect);
        }
        continue;
      }
      if (!(child instanceof Element)) continue;
      const css = getComputedStyle(child);
      if (css.display === "none" || css.position === "absolute" || css.position === "fixed") continue;
      const after = parseFloat(css.marginRight) || 0;
      if (css.display.startsWith("inline-") || REPLACED.has(child.localName)) {
        reach(child.getBoundingClientRect(), after);
      } else if (css.display === "inline" || css.display === "contents") {
        // A pill or a label carries padding and a border past its last word, and the line has to
        // hold them too.
        if (after || parseFloat(css.paddingRight) || parseFloat(css.borderRightWidth)) {
          for (const rect of child.getClientRects()) reach(rect, after);
        }
        if (!walk(child)) return false;
      } else if (TEXT_BLOCKS.has(child.tagName)) {
        if (!walk(child)) return false;
      } else {
        return false;
      }
    }
    return true;
  };

  if (!walk(bubble) || right === -Infinity) return null;
  const fitted = Math.ceil((right - left) / scale) + start + end;
  return fitted < width - 0.5 ? fitted : null;
}
