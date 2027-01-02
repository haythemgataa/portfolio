"use client"

import { useEffect } from "react";
import { track } from "./lib/analytics";

/**
 * How long the page has to have been on screen before leaving it is worth an event. Umami stops
 * counting a visit as a bounce once it has any custom event, so sending this on every exit would
 * take the bounce rate to zero. With a floor, a bounce is a visit that left within ten seconds.
 */
const MIN_VISIBLE_MS = 10_000;

/**
 * Gives a visit its length. Umami has no clock of its own: a visit lasts from its first event to
 * its last, so a reader who opened one page, read it and left had sent a single event and was
 * recorded at 0s. This sends a last one as the page is hidden.
 *
 * `visibilitychange` rather than `pagehide` or `beforeunload`, because it is the last thing a phone
 * reliably reports: an app swiped away while in the background fires nothing more. It also fires on
 * a tab switch, so a reader who comes back and reads on sends another, and the visit grows to it.
 * Each needs its own ten seconds on screen, or flicking between tabs would fill the event list.
 */
const LeaveEvent: React.FC = () => {
  useEffect(() => {
    let visibleMs = 0;
    let shownAt = document.visibilityState === 'visible' ? performance.now() : null;

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        shownAt = performance.now();
        return;
      }
      if (shownAt !== null) visibleMs += performance.now() - shownAt;
      shownAt = null;
      if (visibleMs < MIN_VISIBLE_MS) return;
      visibleMs = 0;
      track('Page left');
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  return null;
};

export default LeaveEvent;
