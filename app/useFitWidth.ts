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
 * Narrowing is checked rather than assumed. A line that fitted at the wider width fits at the
 * narrower one, but a wrapping that weighs the whole paragraph (`pretty`, in Safari) can choose
 * different breaks at a new width; if the bubble comes out taller, it is put back as it was.
 *
 * It gives up on anything that is not text in paragraphs — a link card, a row of pictures — whose
 * width is not a line's. Everything absolutely positioned (the skin, the tail, the time pinned to
 * the corner) is not in the lines and is skipped.
 *
 * All bubbles are done together, in two layouts: the reads of every bubble, then the writes, then
 * the check. On mount (in a microtask, so a commit's bubbles are one batch, before the frame is
 * painted), when the column's width changes, and when a font arrives, since the lines were measured
 * in whatever face was standing in.
 */
export function useFitWidth(
  bubbleRef: RefObject<HTMLElement | null>,
  /** An ancestor as wide as the space the bubble may take, whatever the bubble's own width. */
  frameRef: RefObject<HTMLElement | null>,
  enabled = true,
) {
  useLayoutEffect(() => {
    const bubble = bubbleRef.current;
    const frame = frameRef.current;
    if (!enabled || !bubble || !frame) return;
    register(bubble, frame);
    return () => unregister(bubble, frame);
  }, [bubbleRef, frameRef, enabled]);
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

  const plans = bubbles.map((bubble) => ({ bubble, height: bubble.offsetHeight, width: measure(bubble) }));
  for (const { bubble, width } of plans) if (width != null) bubble.style.width = `${width}px`;
  for (const { bubble, height, width } of plans) {
    if (width != null && bubble.offsetHeight > height + 1) bubble.style.width = "";
  }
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
