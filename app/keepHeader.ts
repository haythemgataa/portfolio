import type { MouseEvent } from "react";

/**
 * Keeps the header as it is across a switch between `/` and `/gallery`.
 *
 * Both pages open the same way, with the header lower down as part of the opening and docking as the
 * page scrolls (`HeroMorph`), and the header is the layout's, so it survives the switch. What decides
 * how it looks is the scroll, though, and a navigation sends the new page to its top, which reopened
 * a docked header. So a press that switches pages asks for the header to be kept (`keepHeader`), its
 * link is told not to scroll (`scroll={false}`), and once the new page is in the document the header
 * scrolls it to where it looks the same: where it was, if it had not docked yet, so an open header
 * stays open until the reader scrolls; otherwise to the end of the drop, the top of the new page with
 * the header docked. See `ChatHeader`.
 *
 * Module state rather than React state because the press and the arrival are in different components
 * (the carousel's front picture opens the gallery too) and nothing has to re-render for it.
 */
let pending: string | null = null;

/**
 * Whether a press on a link will navigate this tab: not one a handler has already cancelled, not a
 * middle or right press, and not a modified one, which opens another tab or window and leaves this
 * page where it is. Asking to keep the header on any of those would leave the request waiting for a
 * navigation that never comes, to be spent on an unrelated one later.
 */
export const navigatesHere = (event: MouseEvent) => (
  !event.defaultPrevented
  && event.button === 0
  && !(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
);

/** Asks for the header to be kept when the page at `href` arrives. */
export const keepHeader = (href: string) => {
  pending = href;
};

/**
 * Whether the navigation that just arrived at `pathname` asked for the header to be kept. Spends the
 * request either way, and only honours it on the page it was made for.
 */
export const takeKeptHeader = (pathname: string) => {
  const asked = pending === pathname;
  pending = null;
  return asked;
};
