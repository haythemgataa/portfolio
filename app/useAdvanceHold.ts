"use client"

import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Whether something that advances on its own should be moving: the case study's image group and the
 * home page's carousel. It holds while a reader is plausibly looking at something in it — the
 * pointer is over it, a keyboard has focus inside it — and while it cannot be seen: less than
 * `threshold` of it on screen, or the tab hidden.
 *
 * Spread `handlers` on the element `ref` points at. Two of them are easy to get wrong, which is why
 * they are written once:
 *
 * - **Only a real pointer holds it.** A touch "hover" is the tap itself and is followed by no leave
 *   until the next tap elsewhere, so it would park the advance indefinitely.
 * - **Only keyboard focus holds it.** A mouse press focuses a button or a link in most engines, and
 *   holding for as long as that focus lingers would stop the advance after any click.
 *
 * The tab's visibility is listened to, not read when a timer fires: a timer that fires in a hidden
 * tab and declines to advance changes nothing a timer effect depends on, so nothing would ever set
 * the next one, and the advance would stop for good.
 */
export function useAdvanceHold<T extends HTMLElement>(threshold: number) {
  const ref = useRef<T>(null);
  const [hovered, setHovered] = useState(false);
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const [inView, setInView] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { threshold });
    observer.observe(el);
    return () => observer.disconnect();
  }, [threshold]);

  useEffect(() => {
    const onChange = () => setPageVisible(document.visibilityState === "visible");
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, []);

  const handlers = useMemo(() => ({
    onPointerEnter: (event: React.PointerEvent) => {
      if (event.pointerType !== "touch") setHovered(true);
    },
    onPointerLeave: () => setHovered(false),
    onFocus: (event: React.FocusEvent) => setKeyboardFocus(event.target.matches(":focus-visible")),
    onBlur: (event: React.FocusEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setKeyboardFocus(false);
    },
  }), []);

  return { ref, running: !hovered && !keyboardFocus && inView && pageVisible, handlers };
}
